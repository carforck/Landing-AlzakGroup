/**
 * Volcado SQL de un esquema de CAPULMON, en JavaScript puro (ESM).
 *
 * Por qué un `.mjs` y no TypeScript: este mismo código lo usan la descarga del
 * panel (/admin/respaldos, que lo importa desde src/lib/respaldos.ts) y el
 * respaldo automático (scripts/respaldo-nocturno.mjs, que corre con `node` a
 * secas). Node 20 no ejecuta TypeScript sin un cargador, y no queremos
 * instalar uno ni compilar aparte; un módulo ESM lo leen los dos tal cual. Los
 * tipos para TypeScript están en respaldos-volcado.d.mts.
 *
 * Por qué no `mysqldump`: en Vercel no existe, y depender de un binario del
 * sistema haría que el respaldo funcione en un equipo y no en otro.
 *
 * Este módulo no importa nada de Next (ni "server-only"), justamente para que
 * el script lo pueda cargar. Nunca debe terminar en el navegador: sólo lo
 * importan módulos de servidor.
 */

import { createGzip } from "node:zlib";
import { Readable, Transform, pipeline } from "node:stream";
import mysql from "mysql2/promise";

/**
 * Nombres de esquema aceptados. El esquema sale siempre de la base central,
 * pero se valida igual antes de usarlo en SQL: es la última barrera si alguien
 * llegara a guardar ahí un nombre raro.
 */
export const ESQUEMA_VALIDO = /^[A-Za-z0-9_]{1,64}$/;

/** Filas por INSERT. 500 es lo que suele usar mysqldump con tablas medianas. */
const FILAS_POR_LOTE = 500;
/**
 * Tope de tamaño por INSERT (1 MB), por si una tabla trae textos largos: el
 * servidor rechaza sentencias más grandes que max_allowed_packet.
 */
const BYTES_POR_LOTE = 1024 * 1024;

const VARIABLES_CAPULMON = ["CAPULMON_DB_HOST", "CAPULMON_DB_USER", "CAPULMON_DB_PASSWORD"];

/**
 * Conexión propia, de solo lectura, al servidor de los centros.
 *
 * No se toma del pool del panel (src/lib/capulmon-db.ts) por dos razones: una
 * copia mantiene la conexión ocupada mientras se descarga, y el pool sólo
 * tiene cuatro; y aquí se cambian variables de sesión (zona horaria, tiempo de
 * espera) que no deben quedar pegadas a conexiones que luego reusa el tablero.
 * Se abre una por copia y se cierra al terminar.
 *
 * Igual que el pool, fuerza `READ ONLY` en el servidor: una copia jamás
 * escribe, y si algo se escapara, MySQL lo rechazaría.
 */
export async function abrirConexionCapulmon(env = process.env) {
  const faltan = VARIABLES_CAPULMON.filter((k) => !env[k]);
  if (faltan.length) throw new Error(`Faltan variables de entorno: ${faltan.join(", ")}`);
  const conexion = await mysql.createConnection({
    host: env.CAPULMON_DB_HOST,
    port: Number(env.CAPULMON_DB_PORT || 3306),
    user: env.CAPULMON_DB_USER,
    password: env.CAPULMON_DB_PASSWORD,
    charset: "utf8mb4",
    connectTimeout: 8_000,
    // Una sola sentencia por consulta: nada de concatenar órdenes por error.
    multipleStatements: false,
  });
  try {
    await conexion.query("SET SESSION TRANSACTION READ ONLY");
    // Las fechas TIMESTAMP se leen en UTC y el archivo lo declara, como hace
    // mysqldump: así la copia restaura igual en un servidor con otra zona.
    await conexion.query("SET SESSION time_zone = '+00:00'");
    // Si quien descarga va lento, el servidor espera hasta 10 minutos antes
    // de cortar (por defecto son 60 s).
    await conexion.query("SET SESSION net_write_timeout = 600");
  } catch (e) {
    conexion.destroy();
    throw e;
  }
  return conexion;
}

/** Fecha y hora de Bogotá en `AAAAMMDD-HHmm`, para el nombre del archivo. */
export function sello(fecha = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(fecha)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}`;
}

/** `<slug>-<esquema>-<AAAAMMDD-HHmm>.sql.gz`. El slug ya viene limpio de la base central. */
export function nombreArchivo(slug, esquema, fecha = new Date()) {
  const s = String(slug).toLowerCase().replace(/[^a-z0-9-]/g, "") || "empresa";
  return `${s}-${esquema}-${sello(fecha)}.sql.gz`;
}

/**
 * Reconoce sólo los archivos que genera este módulo. La retención del script
 * borra únicamente lo que coincide con esto, nunca otra cosa del directorio.
 */
export const ARCHIVO_PROPIO = /^[a-z0-9-]+-[A-Za-z0-9_]{1,64}-\d{8}-\d{4}\.sql\.gz$/;

/**
 * Conversión de tipos al leer las filas. Lo que no se toca lo convierte mysql2
 * como siempre; se corrigen los casos en que su conversión no sirve para
 * reescribir el valor en SQL:
 *  - JSON: mysql2 lo convierte en objeto y `escape` lo volvería `clave = valor`.
 *  - GEOMETRY: lo convierte en coordenadas; se guarda el binario tal cual.
 */
function tipos(campo, siguiente) {
  if (campo.type === "JSON") return campo.string("utf8");
  if (campo.type === "GEOMETRY") return campo.buffer();
  return siguiente();
}

/**
 * Orden de creación de las vistas: si una vista usa otra, la usada va antes.
 * Basta con buscar el nombre entre comillas invertidas en la definición, que
 * es como lo escribe SHOW CREATE VIEW.
 */
function ordenarVistas(vistas) {
  const pendientes = new Map(vistas.map((v) => [v.nombre, v]));
  const orden = [];
  while (pendientes.size) {
    let avanzo = false;
    for (const [nombre, v] of pendientes) {
      const depende = [...pendientes.keys()].some((otra) => otra !== nombre && v.sql.includes(`\`${otra}\``));
      if (!depende) {
        orden.push(v);
        pendientes.delete(nombre);
        avanzo = true;
      }
    }
    // Ciclo (no debería existir en MySQL): se sueltan en el orden que quedaron.
    if (!avanzo) {
      orden.push(...pendientes.values());
      break;
    }
  }
  return orden;
}

/**
 * Genera el SQL por partes. Es un generador asíncrono: Readable.from sólo le
 * pide la siguiente parte cuando quien descarga (o el disco) está listo, así
 * que la tabla nunca se carga entera en memoria.
 */
async function* generarSql(conexion, esquema, resumen) {
  const id = (n) => mysql.escapeId(n);
  const [[servidor]] = await conexion.query("SELECT @@hostname AS host, VERSION() AS version");

  // Foto coherente de todas las tablas, como `mysqldump --single-transaction`:
  // lo que se escriba en la base mientras dura la copia no entra a medias.
  await conexion.query("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  await conexion.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");

  yield [
    "-- Copia de seguridad CAPULMON (ALZAK)",
    `-- Esquema: ${esquema}`,
    `-- Servidor: ${servidor.host} (MySQL ${servidor.version})`,
    `-- Generada: ${new Date().toISOString()}`,
    "--",
    "-- CONTIENE DATOS PERSONALES Y DE SALUD (Ley 1581 de 2012). Guárdela en un lugar",
    "-- seguro, no la envíe por correo ni por chat y bórrela cuando ya no se necesite.",
    "--",
    "-- Restaurar (SOBRESCRIBE las tablas del mismo nombre en la base destino):",
    "--   gunzip -c archivo.sql.gz | mysql -u <usuario> -p <base_destino>",
    "",
    "SET NAMES utf8mb4;",
    "SET TIME_ZONE = '+00:00';",
    // Sin NO_BACKSLASH_ESCAPES (los textos van escapados con barra invertida)
    // y con NO_AUTO_VALUE_ON_ZERO, para que un id 0 no se vuelva otro número.
    "SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';",
    "SET FOREIGN_KEY_CHECKS = 0;",
    "SET UNIQUE_CHECKS = 0;",
    "",
    "",
  ].join("\n");

  const [listado] = await conexion.query({ sql: `SHOW FULL TABLES FROM ${id(esquema)}`, rowsAsArray: true });
  const tablas = listado.filter((f) => f[1] !== "VIEW").map((f) => f[0]);
  const vistas = listado.filter((f) => f[1] === "VIEW").map((f) => f[0]);

  for (const tabla of tablas) {
    const [[crear]] = await conexion.query(`SHOW CREATE TABLE ${id(esquema)}.${id(tabla)}`);
    yield `--\n-- Tabla ${id(tabla)}\n--\n\nDROP TABLE IF EXISTS ${id(tabla)};\n${crear["Create Table"]};\n\n`;

    // Las columnas generadas no se insertan: MySQL las calcula y rechaza un valor dado.
    const [columnas] = await conexion.query(
      `SELECT COLUMN_NAME AS nombre FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND EXTRA NOT LIKE '%GENERATED%'
        ORDER BY ORDINAL_POSITION`,
      [esquema, tabla],
    );
    const lista = columnas.map((c) => id(c.nombre)).join(", ");
    const encabezado = `INSERT INTO ${id(tabla)} (${lista}) VALUES\n`;

    // Lectura en flujo con la API de callbacks de mysql2: el flujo pausa la
    // conexión cuando el lote no se ha consumido (contrapresión).
    const flujo = conexion.connection
      .query({ sql: `SELECT ${lista} FROM ${id(esquema)}.${id(tabla)}`, rowsAsArray: true, dateStrings: true, typeCast: tipos })
      .stream({ highWaterMark: FILAS_POR_LOTE });

    let lote = [];
    let bytesLote = 0;
    let filas = 0;
    for await (const fila of flujo) {
      const tupla = `(${fila.map((v) => mysql.escape(v)).join(",")})`;
      lote.push(tupla);
      bytesLote += tupla.length;
      filas++;
      if (lote.length >= FILAS_POR_LOTE || bytesLote >= BYTES_POR_LOTE) {
        yield `${encabezado}${lote.join(",\n")};\n`;
        lote = [];
        bytesLote = 0;
      }
    }
    if (lote.length) yield `${encabezado}${lote.join(",\n")};\n`;
    yield `-- ${filas} filas en ${id(tabla)}\n\n`;

    resumen.tablas++;
    resumen.filas += filas;
    resumen.porTabla[tabla] = filas;
  }

  // Las vistas al final, cuando ya existen las tablas que consultan.
  const definiciones = [];
  for (const vista of vistas) {
    const [[crear]] = await conexion.query(`SHOW CREATE VIEW ${id(esquema)}.${id(vista)}`);
    // Se quita el DEFINER: el usuario original puede no existir donde se
    // restaure, y entonces la vista no se podría crear.
    const sql = String(crear["Create View"]).replace(/\sDEFINER=`[^`]*`@`[^`]*`/, "");
    definiciones.push({ nombre: vista, sql });
  }
  for (const v of ordenarVistas(definiciones)) {
    yield `--\n-- Vista ${id(v.nombre)}\n--\n\nDROP VIEW IF EXISTS ${id(v.nombre)};\n${v.sql};\n\n`;
    resumen.tablas++;
    resumen.porTabla[v.nombre] = null;
  }

  await conexion.query("COMMIT");
  yield "SET UNIQUE_CHECKS = 1;\nSET FOREIGN_KEY_CHECKS = 1;\n\n-- Fin de la copia\n";
}

/**
 * Copia un esquema completo como flujo `.sql.gz`.
 *
 * Devuelve el flujo comprimido, para mandarlo a una respuesta HTTP o a un
 * archivo, y una promesa con el resumen (bytes comprimidos, tablas, filas)
 * que se cumple cuando el último byte salió, o falla si la copia se corta.
 *
 * La conexión pasa a ser del volcado: se cierra sola al terminar y se
 * destruye si hay error o si quien descarga se va a mitad de camino.
 */
export function volcarEsquema(conexion, esquema) {
  if (!ESQUEMA_VALIDO.test(esquema)) throw new Error(`Nombre de esquema no válido: ${esquema}`);

  const resumen = { bytes: 0, tablas: 0, filas: 0, porTabla: {} };
  let terminar;
  let fallar;
  const resultado = new Promise((ok, mal) => {
    terminar = ok;
    fallar = mal;
  });
  // Quien sólo quiere el flujo puede ignorar la promesa sin que Node avise
  // de un rechazo sin atender; quien la espera recibe el error igual.
  resultado.catch(() => {});

  // Cuenta los bytes comprimidos al pasar, sin guardarlos.
  const contador = new Transform({
    transform(trozo, _cod, listo) {
      resumen.bytes += trozo.length;
      listo(null, trozo);
    },
  });

  pipeline(Readable.from(generarSql(conexion, esquema, resumen)), createGzip({ level: 6 }), contador, (error) => {
    if (error) {
      conexion.destroy();
      fallar(error);
    } else {
      conexion.end().catch(() => conexion.destroy());
      terminar(resumen);
    }
  });

  return { flujo: contador, resultado };
}

/**
 * Deja una copia en la tabla `respaldos` de la base central. Recibe cualquier
 * conexión de mysql2/promise: la del panel (dentro de la transacción de la
 * auditoría) o la del script nocturno.
 *
 * Las horas se calculan con el reloj del servidor de la base central (NOW),
 * igual que `auditoria.fecha`, para que todo el registro use la misma zona.
 */
export async function registrarRespaldo(c, r) {
  const ms = Math.max(0, Math.round(r.duracionMs));
  const [res] = await c.query(
    `INSERT INTO respaldos
       (empresa_id, esquema, origen, inicio, fin, estado, bytes, tablas, filas, archivo, error, actor)
     VALUES (?, ?, ?, NOW(3) - INTERVAL ? MICROSECOND, NOW(3), ?, ?, ?, ?, ?, ?, ?)`,
    [
      r.empresaId ?? null,
      r.esquema,
      r.origen,
      ms * 1000,
      r.estado,
      r.bytes ?? null,
      r.tablas ?? null,
      r.filas ?? null,
      r.archivo ?? null,
      r.error ? String(r.error).slice(0, 500) : null,
      r.actor ?? null,
    ],
  );
  return res.insertId;
}
