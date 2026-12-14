import "server-only";
import mysql from "mysql2/promise";
import { faltaConfiguracionCentral, listarEmpresas } from "./portal-central";

/**
 * Acceso de solo lectura a las bases de CAPULMON para la vista de administración.
 *
 * Replica lo que hace el tablero `dash-seguimiento-capulmon`: una sola cuenta
 * con permiso de lectura sobre las cinco bases de los centros, consultadas por
 * nombre completo de esquema.
 *
 * Tres cosas que no conviene cambiar a la ligera:
 *
 *  1. Las credenciales llegan por variables de entorno. En los proyectos de
 *     Shiny viven en un `init.json` que en tres repositorios acabó versionado;
 *     aquí eso no puede ocurrir porque no hay archivo que olvidar en el commit.
 *  2. Si faltan las variables, el módulo no se conecta y lo dice. Es preferible
 *     fallar de forma visible a arrastrar una configuración a medias.
 *  3. Sólo se piden agregados: conteos y fechas. Ninguna consulta trae columnas
 *     que identifiquen a un paciente.
 */

/**
 * Respaldo: los cinco centros tal como estaban fijados en el código. Sólo se
 * usa si la base central del portal no está configurada (hoy, producción) o
 * no responde; con ella, la lista sale de las empresas activas del panel.
 */
const CENTROS_FIJOS: Record<string, string> = {
  Biotorax: "capulmonDB",
  Foscal: "capulmon_foscal_DB",
  SURA: "capulmon_sura_DB",
  Medisinu: "capulmon_medisinu_DB",
  Sanitas: "capulmon_sanitas_DB",
};

/** Nombre del centro tal como se muestra (el de la empresa en el panel). */
export type Centro = string;

export type CentroInfo = {
  nombre: Centro;
  esquema: string;
  /** Id y ruta de la empresa en la base central; null con la lista de respaldo. */
  empresaId: number | null;
  slug: string | null;
};

/**
 * Los centros que entran en el seguimiento: las empresas activas de la base
 * central, sin la de prueba. Así una empresa creada en el panel aparece aquí
 * sin tocar código, y una desactivada deja de contar.
 */
export async function centrosSeguimiento(): Promise<CentroInfo[]> {
  if (!faltaConfiguracionCentral().length) {
    try {
      const empresas = await listarEmpresas();
      return empresas
        .filter((e) => e.activa && !e.prueba)
        .map((e) => ({ nombre: e.nombre, esquema: e.esquema, empresaId: e.id, slug: e.slug }));
    } catch {
      // Base central caída: se sigue con la lista de respaldo.
    }
  }
  return Object.entries(CENTROS_FIJOS).map(([nombre, esquema]) => ({ nombre, esquema, empresaId: null, slug: null }));
}

export type ResumenCentro = {
  centro: Centro;
  esquema: string;
  empresaId: number | null;
  slug: string | null;
  alto: number;
  moderado: number;
  bajo: number;
  total: number;
  ultimoRegistro: string | null;
};

export type Resumen = {
  centros: ResumenCentro[];
  caidos: Centro[];
  total: number;
  porNivel: { alto: number; moderado: number; bajo: number };
};

export class ConfiguracionAusente extends Error {
  constructor(public faltan: string[]) {
    super(`Faltan variables de entorno: ${faltan.join(", ")}`);
    this.name = "ConfiguracionAusente";
  }
}

const REQUERIDAS = [
  "CAPULMON_DB_HOST",
  "CAPULMON_DB_USER",
  "CAPULMON_DB_PASSWORD",
] as const;

export function faltaConfiguracion(): string[] {
  return REQUERIDAS.filter((k) => !process.env[k]);
}

function config(): mysql.PoolOptions {
  const faltan = faltaConfiguracion();
  if (faltan.length) throw new ConfiguracionAusente(faltan);

  return {
    host: process.env.CAPULMON_DB_HOST,
    port: Number(process.env.CAPULMON_DB_PORT ?? 3306),
    user: process.env.CAPULMON_DB_USER,
    password: process.env.CAPULMON_DB_PASSWORD,
    database: process.env.CAPULMON_DB_NAME ?? "AnaliticaDB",
    waitForConnections: true,
    // El servidor de base es el más pequeño del catálogo (un núcleo, 1 GB) y
    // sostiene las cinco aplicaciones en producción: conviene no apretarlo.
    connectionLimit: 4,
    maxIdle: 2,
    idleTimeout: 30_000,
    connectTimeout: 8_000,
  };
}

/**
 * El pool se guarda en `globalThis` porque en desarrollo Next recarga los
 * módulos en cada cambio: sin esto se abriría una conexión nueva por recarga
 * hasta agotar el límite del servidor.
 */
const global_ = globalThis as unknown as { _capulmonPool?: mysql.Pool };

export function pool(): mysql.Pool {
  if (!global_._capulmonPool) {
    const p = mysql.createPool(config());
    /*
     * Solo lectura forzada en el servidor, en cada conexión nueva. El usuario
     * de base que usa hoy el despliegue tiene permiso de escritura sobre todo
     * el servidor; mientras no se cambie por uno de solo lectura, esto hace que
     * MySQL rechace cualquier INSERT, UPDATE o DELETE que se escape por error.
     *
     * El evento entrega la conexión base (API de callbacks) antes de cederla a
     * quien la pidió, y las consultas de una conexión se ejecutan en orden, así
     * que esta sentencia siempre va por delante de la primera consulta real.
     */
    p.on("connection", (conn) => {
      (conn as unknown as { query: (sql: string) => void }).query(
        "SET SESSION TRANSACTION READ ONLY",
      );
    });
    global_._capulmonPool = p;
  }
  return global_._capulmonPool;
}

/**
 * Expresión SQL que normaliza la columna `fecha`.
 *
 * Cada centro la guarda distinto y algunos mezclan formatos dentro de la misma
 * tabla: Foscal tiene un 30 % en `dd/mm/aaaa hh:mm` y el resto en ISO, y Sanitas
 * la declara como `date` mientras los demás usan `text`. Probar los cuatro
 * formatos en orden y quedarse con el primero que resuelva lleva el parseo al
 * 100 % en los cinco centros; con una sola máscara se perdía casi un tercio de
 * Foscal.
 *
 * Es la causa del hallazgo "estructura de datos inconsistente" de la propuesta
 * de arquitectura. Esto lo salva al leer, pero lo correcto es unificar el
 * esquema en origen.
 */
export const FECHA = `COALESCE(
  STR_TO_DATE(LEFT(fecha,19),'%Y-%m-%d %H:%i:%s'),
  STR_TO_DATE(LEFT(fecha,16),'%d/%m/%Y %H:%i'),
  STR_TO_DATE(LEFT(fecha,10),'%d/%m/%Y'),
  STR_TO_DATE(LEFT(fecha,10),'%Y-%m-%d')
)`;

/**
 * Conteo por nivel de riesgo y último registro de cada centro.
 *
 * Se lanza una consulta por centro en lugar del UNION que usa el tablero: si un
 * esquema no responde se pierde ese centro y no el informe entero, y además se
 * puede decir cuál falló.
 */
export async function obtenerResumen(lista?: CentroInfo[]): Promise<Resumen> {
  const p = pool();
  const centrosLista = lista ?? (await centrosSeguimiento());

  const resultados = await Promise.all(
    centrosLista.map(async (info): Promise<ResumenCentro | null> => {
      const { nombre: centro, esquema } = info;
      try {
        const [filas] = await p.query<mysql.RowDataPacket[]>(
          `SELECT class_risk AS nivel,
                  COUNT(*) AS total,
                  DATE_FORMAT(MAX(${FECHA}), '%Y-%m-%d %H:%i:%s') AS ultima
             FROM \`${esquema}\`.data
            WHERE class_risk IN ('Riesgo alto','Riesgo moderado','Riesgo bajo')
            GROUP BY class_risk`,
        );

        const r: ResumenCentro = {
          centro,
          esquema,
          empresaId: info.empresaId,
          slug: info.slug,
          alto: 0,
          moderado: 0,
          bajo: 0,
          total: 0,
          ultimoRegistro: null,
        };

        for (const f of filas) {
          const n = Number(f.total) || 0;
          if (f.nivel === "Riesgo alto") r.alto = n;
          else if (f.nivel === "Riesgo moderado") r.moderado = n;
          else if (f.nivel === "Riesgo bajo") r.bajo = n;
          r.total += n;

          const u = f.ultima ? String(f.ultima) : null;
          if (u && (!r.ultimoRegistro || u > r.ultimoRegistro)) r.ultimoRegistro = u;
        }
        return r;
      } catch {
        return null;
      }
    }),
  );

  const centros: ResumenCentro[] = [];
  const caidos: Centro[] = [];
  resultados.forEach((r, i) => (r ? centros.push(r) : caidos.push(centrosLista[i].nombre)));

  centros.sort((a, b) => b.total - a.total);

  return {
    centros,
    caidos,
    total: centros.reduce((a, c) => a + c.total, 0),
    porNivel: {
      alto: centros.reduce((a, c) => a + c.alto, 0),
      moderado: centros.reduce((a, c) => a + c.moderado, 0),
      bajo: centros.reduce((a, c) => a + c.bajo, 0),
    },
  };
}



export type PuntoSerie = { mes: string; total: number; porCentro: Record<Centro, number> };

/**
 * Registros por mes y centro, para la gráfica de evolución.
 *
 * Se agrupa por mes y no por día: con 2.026 registros repartidos en diez meses,
 * el detalle diario da una línea de ruido en la que no se distingue nada.
 */
export async function obtenerSerie(lista?: CentroInfo[]): Promise<PuntoSerie[]> {
  const p = pool();
  const centrosLista = lista ?? (await centrosSeguimiento());

  const porCentro = await Promise.all(
    centrosLista.map(async ({ nombre: centro, esquema }) => {
      try {
        const [filas] = await p.query<mysql.RowDataPacket[]>(
          `SELECT DATE_FORMAT(${FECHA}, '%Y-%m') AS mes, COUNT(*) AS n
             FROM \`${esquema}\`.data
            WHERE ${FECHA} IS NOT NULL
            GROUP BY mes`,
        );
        return { centro, filas };
      } catch {
        return { centro, filas: [] as mysql.RowDataPacket[] };
      }
    }),
  );

  const mapa = new Map<string, PuntoSerie>();
  for (const { centro, filas } of porCentro) {
    for (const f of filas) {
      const mes = String(f.mes);
      const n = Number(f.n) || 0;
      const punto = mapa.get(mes) ?? { mes, total: 0, porCentro: {} };
      punto.porCentro[centro] = (punto.porCentro[centro] ?? 0) + n;
      punto.total += n;
      mapa.set(mes, punto);
    }
  }

  return [...mapa.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

export type Metricas = {
  /** Registros en la ventana de 7 dias que termina en el ultimo dia con datos. */
  ultimos7: number;
  /** Media de registros por dia, contando solo los dias que tuvieron registros. */
  promedioDiario: number;
  diasConRegistro: number;
  ultimoDia: string | null;
};

/**
 * Metricas de cabecera, replicando las del tablero `dash-seguimiento-capulmon`.
 *
 * Dos definiciones que conviene no cambiar sin avisar, porque son las que hacen
 * que las cifras coincidan con el tablero que ya usa Gerencia:
 *
 *  · "Ultimos 7 dias" cuenta hacia atras desde el ULTIMO DIA CON REGISTROS, no
 *    desde hoy. Si nadie registra durante un mes, la cifra sigue mostrando la
 *    ultima semana con actividad en lugar de caer a cero.
 *  · "Promedio diario" divide entre los dias que tuvieron registros, no entre
 *    los dias del calendario. Los fines de semana sin actividad no hunden la
 *    media.
 */
export async function obtenerMetricas(lista?: CentroInfo[]): Promise<Metricas> {
  const p = pool();
  const centrosLista = lista ?? (await centrosSeguimiento());

  const porDia = new Map<string, number>();
  await Promise.all(
    centrosLista.map(async ({ esquema }) => {
      try {
        const [filas] = await p.query<mysql.RowDataPacket[]>(
          `SELECT DATE_FORMAT(${FECHA}, '%Y-%m-%d') AS dia, COUNT(*) AS n
             FROM \`${esquema}\`.data
            WHERE ${FECHA} IS NOT NULL
            GROUP BY dia`,
        );
        for (const f of filas) {
          const dia = String(f.dia).slice(0, 10);
          porDia.set(dia, (porDia.get(dia) ?? 0) + (Number(f.n) || 0));
        }
      } catch {
        // Un centro caido no invalida las metricas de los demas.
      }
    }),
  );

  if (porDia.size === 0) {
    return { ultimos7: 0, promedioDiario: 0, diasConRegistro: 0, ultimoDia: null };
  }

  const dias = [...porDia.keys()].sort();
  const ultimoDia = dias[dias.length - 1];

  const corte = new Date(`${ultimoDia}T00:00:00`);
  corte.setDate(corte.getDate() - 6);
  const desde = corte.toISOString().slice(0, 10);

  let ultimos7 = 0;
  let total = 0;
  for (const [dia, n] of porDia) {
    total += n;
    if (dia >= desde) ultimos7 += n;
  }

  return {
    ultimos7,
    promedioDiario: total / porDia.size,
    diasConRegistro: porDia.size,
    ultimoDia,
  };
}

export type RegistroAlto = {
  centro: Centro;
  fecha: string | null;
  edad: number | null;
  sexo: string | null;
  score: number | null;
  prob: number | null;
};

export type PaginaRegistros = {
  filas: RegistroAlto[];
  total: number;
  pagina: number;
  paginas: number;
  porPagina: number;
};

/**
 * Registros en riesgo alto, con paginación.
 *
 * Sin centro devuelve los de los cinco, cada fila con el suyo. Se consulta cada
 * esquema por separado y se ordena en memoria: un UNION sobre cinco bases con
 * ORDER BY y LIMIT obliga al servidor a materializar el conjunto entero, y ese
 * servidor es el más pequeño del catálogo. Con dos mil registros compensa traer
 * las fechas y ordenar aquí.
 *
 * ANONIMIZADO más estricto que el tablero original: aquel descarta `documento`,
 * `nombre` y `apellido`, pero deja pasar `tipo_doc`, `fecha_nac` y `user`, que
 * también identifican. Aquí se piden SOLO las columnas de la tabla, así que
 * ninguna otra puede colarse si el esquema cambia.
 */
export async function obtenerRegistrosAltos({
  centro,
  pagina = 1,
  porPagina = 25,
}: {
  centro?: Centro | null;
  pagina?: number;
  porPagina?: number;
}): Promise<PaginaRegistros> {
  const p = pool();
  const todos = await centrosSeguimiento();
  const objetivo = centro ? todos.filter((c) => c.nombre === centro) : todos;

  const porCentro = await Promise.all(
    objetivo.map(async ({ nombre: c, esquema }) => {
      try {
        const [filas] = await p.query<mysql.RowDataPacket[]>(
          `SELECT DATE_FORMAT(${FECHA}, '%Y-%m-%d %H:%i') AS fecha,
                  edad, sexo, risk AS score, prob
             FROM \`${esquema}\`.data
            WHERE class_risk = 'Riesgo alto'`,
        );
        return filas.map(
          (f): RegistroAlto => ({
            centro: c,
            fecha: f.fecha ? String(f.fecha) : null,
            edad: f.edad === null ? null : Number(f.edad),
            sexo: f.sexo === null ? null : String(f.sexo),
            score: f.score === null ? null : Number(f.score),
            prob: f.prob === null ? null : Number(f.prob),
          }),
        );
      } catch {
        return [] as RegistroAlto[];
      }
    }),
  );

  // Más recientes primero. Las fechas ya vienen normalizadas a texto ISO, así
  // que ordenar como cadena equivale a ordenar cronológicamente.
  const todas = porCentro.flat().sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""));

  const total = todas.length;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const actual = Math.min(Math.max(1, pagina), paginas);
  const desde = (actual - 1) * porPagina;

  return {
    filas: todas.slice(desde, desde + porPagina),
    total,
    pagina: actual,
    paginas,
    porPagina,
  };
}

export type AlmacenamientoCentro = {
  centro: Centro;
  esquema: string;
  empresaId: number | null;
  /** Datos más índices de todas las tablas del esquema, en bytes. */
  bytes: number;
  tablas: number;
  /** Filas reales de la tabla `data` (COUNT exacto, no la estimación de InnoDB). */
  registros: number | null;
  /** Último cambio que MySQL tiene anotado en alguna tabla; puede faltar. */
  actualizado: string | null;
  /** Texto del fallo si este centro no respondió; el resto sigue. */
  error: string | null;
};

export type Almacenamiento = {
  centros: AlmacenamientoCentro[];
  totalBytes: number;
  totalRegistros: number;
};

/**
 * Cuánto ocupa en disco la base de cada centro, para el Inicio del panel.
 *
 * El tamaño sale de `information_schema.TABLES` (datos más índices) y no de
 * contar filas: es lo que de verdad pesa en el servidor, que es pequeño y
 * comparte disco con las cinco aplicaciones. Para el número de registros, en
 * cambio, se hace un COUNT real sobre `data`, porque `TABLE_ROWS` en InnoDB es
 * una estimación que puede desviarse bastante y no cuadraría con el resumen.
 *
 * El esquema va como parámetro en la consulta al catálogo; en el COUNT no se
 * puede parametrizar un identificador, así que se usa el mismo nombre que ya
 * viene de la base central (igual que en las demás consultas de este módulo),
 * escapando las comillas invertidas por si acaso.
 *
 * Un centro por consulta, por la misma razón que en `obtenerResumen`: si uno
 * falla se informa ese y los demás se muestran.
 */
export async function obtenerAlmacenamiento(lista?: CentroInfo[]): Promise<Almacenamiento> {
  const p = pool();
  const centrosLista = lista ?? (await centrosSeguimiento());

  const centros = await Promise.all(
    centrosLista.map(async (info): Promise<AlmacenamientoCentro> => {
      const base: AlmacenamientoCentro = {
        centro: info.nombre,
        esquema: info.esquema,
        empresaId: info.empresaId,
        bytes: 0,
        tablas: 0,
        registros: null,
        actualizado: null,
        error: null,
      };
      try {
        const [catalogo] = await p.query<mysql.RowDataPacket[]>(
          `SELECT COUNT(*) AS tablas,
                  COALESCE(SUM(DATA_LENGTH + INDEX_LENGTH), 0) AS bytes,
                  DATE_FORMAT(MAX(UPDATE_TIME), '%Y-%m-%d %H:%i:%s') AS actualizado
             FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = ?`,
          [info.esquema],
        );
        const c = catalogo[0] ?? {};
        base.tablas = Number(c.tablas) || 0;
        base.bytes = Number(c.bytes) || 0;
        base.actualizado = c.actualizado ? String(c.actualizado) : null;
        // Sin tablas visibles: o el esquema no existe o la cuenta no lo ve.
        if (base.tablas === 0) {
          base.error = "El esquema no existe o la cuenta no tiene acceso";
          return base;
        }

        const esquema = info.esquema.replace(/`/g, "``");
        const [conteo] = await p.query<mysql.RowDataPacket[]>(`SELECT COUNT(*) AS n FROM \`${esquema}\`.data`);
        base.registros = Number(conteo[0]?.n) || 0;
        return base;
      } catch (e) {
        base.error = e instanceof Error ? e.message : "Error desconocido";
        return base;
      }
    }),
  );

  return {
    centros,
    totalBytes: centros.reduce((a, c) => a + c.bytes, 0),
    totalRegistros: centros.reduce((a, c) => a + (c.registros ?? 0), 0),
  };
}

/** Tamaño legible en es-CO: 1.024 bytes por KB, como lo muestra MySQL Workbench. */
export function formatoBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  const unidades = ["bytes", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < unidades.length - 1) {
    v /= 1024;
    i++;
  }
  // Un decimal solo cuando aporta: "1,4 MB" sí, "64,0 KB" no.
  const decimales = i === 0 || v >= 100 ? 0 : 1;
  return `${v.toLocaleString("es-CO", { maximumFractionDigits: decimales })} ${unidades[i]}`;
}

/** Un centro en el reporte de seguimiento del Inicio, con todo lo que pinta. */
export type ReporteCentro = ResumenCentro & {
  /** TODAS las filas de `data`, también las que no tienen riesgo calculado (la cifra del tablero de Shiny). */
  registros: number;
  /** Filas sin `class_risk` válido: explican la diferencia entre `registros` y `total`. */
  sinRiesgo: number;
  /** Filas cuya fecha no se pudo normalizar: cuentan en el total pero no en la gráfica. */
  sinFecha: number;
  /** Último registro de cualquier fila (con o sin riesgo), "AAAA-MM-DD hh:mm:ss". */
  ultimaFila: string | null;
  /** Conteo diario ["AAAA-MM-DD", n], en orden. */
  dias: [string, number][];
};

export type Reporte = { centros: ReporteCentro[]; caidos: Centro[] };

/**
 * Todo el reporte de seguimiento en UNA consulta por centro.
 *
 * Agrupar por día con los niveles como sumas condicionales da a la vez la
 * serie diaria, los totales por nivel, el total de filas y el último registro.
 * Así el Inicio pide un solo recorrido de cada tabla en lugar de tres
 * (resumen, métricas y serie), que en un servidor de un núcleo se nota.
 *
 * La fecha se normaliza una vez en la subconsulta con la misma expresión
 * `FECHA` de todo el módulo; las filas que no la resuelven caen en el grupo
 * de día NULL y se cuentan aparte. Un centro que falla no tumba a los demás.
 */
export async function obtenerReporte(lista?: CentroInfo[]): Promise<Reporte> {
  const p = pool();
  const centrosLista = lista ?? (await centrosSeguimiento());
  const NIVELES_SQL = "('Riesgo alto','Riesgo moderado','Riesgo bajo')";

  const resultados = await Promise.all(
    centrosLista.map(async (info): Promise<ReporteCentro | null> => {
      try {
        const esquema = info.esquema.replace(/`/g, "``");
        const [filas] = await p.query<mysql.RowDataPacket[]>(
          `SELECT DATE_FORMAT(f, '%Y-%m-%d') AS dia,
                  COUNT(*) AS n,
                  SUM(class_risk = 'Riesgo alto') AS alto,
                  SUM(class_risk = 'Riesgo moderado') AS moderado,
                  SUM(class_risk = 'Riesgo bajo') AS bajo,
                  DATE_FORMAT(MAX(f), '%Y-%m-%d %H:%i:%s') AS ultima,
                  DATE_FORMAT(MAX(CASE WHEN class_risk IN ${NIVELES_SQL} THEN f END), '%Y-%m-%d %H:%i:%s') AS ultima_riesgo
             FROM (SELECT ${FECHA} AS f, class_risk FROM \`${esquema}\`.data) t
            GROUP BY dia
            ORDER BY dia`,
        );

        const r: ReporteCentro = {
          centro: info.nombre,
          esquema: info.esquema,
          empresaId: info.empresaId,
          slug: info.slug,
          alto: 0,
          moderado: 0,
          bajo: 0,
          total: 0,
          ultimoRegistro: null,
          registros: 0,
          sinRiesgo: 0,
          sinFecha: 0,
          ultimaFila: null,
          dias: [],
        };
        const mayor = (a: string | null, b: unknown) => {
          const v = b ? String(b) : null;
          return v && (!a || v > a) ? v : a;
        };
        for (const f of filas) {
          const n = Number(f.n) || 0;
          r.registros += n;
          r.alto += Number(f.alto) || 0;
          r.moderado += Number(f.moderado) || 0;
          r.bajo += Number(f.bajo) || 0;
          r.ultimaFila = mayor(r.ultimaFila, f.ultima);
          r.ultimoRegistro = mayor(r.ultimoRegistro, f.ultima_riesgo);
          if (f.dia) r.dias.push([String(f.dia).slice(0, 10), n]);
          else r.sinFecha += n;
        }
        // Igual que en obtenerResumen: el total del centro son las encuestas con riesgo.
        r.total = r.alto + r.moderado + r.bajo;
        r.sinRiesgo = r.registros - r.total;
        return r;
      } catch {
        return null;
      }
    }),
  );

  const centros: ReporteCentro[] = [];
  const caidos: Centro[] = [];
  resultados.forEach((r, i) => (r ? centros.push(r) : caidos.push(centrosLista[i].nombre)));
  return { centros, caidos };
}

/**
 * Las métricas de cabecera calculadas sobre la serie diaria ya leída, con las
 * mismas dos definiciones de `obtenerMetricas` (ventana de 7 días que termina
 * en el último día con registros; media sobre días con registros). Existe para
 * que el Inicio no repita la consulta por día que ya hizo `obtenerReporte`.
 * La resta de días se hace en UTC para que el huso del servidor no la mueva.
 */
export function metricasDeDias(porDia: Map<string, number>): Metricas {
  if (porDia.size === 0) return { ultimos7: 0, promedioDiario: 0, diasConRegistro: 0, ultimoDia: null };
  const dias = [...porDia.keys()].sort();
  const ultimoDia = dias[dias.length - 1];
  const corte = new Date(`${ultimoDia}T00:00:00Z`);
  corte.setUTCDate(corte.getUTCDate() - 6);
  const desde = corte.toISOString().slice(0, 10);
  let ultimos7 = 0;
  let total = 0;
  for (const [dia, n] of porDia) {
    total += n;
    if (dia >= desde) ultimos7 += n;
  }
  return { ultimos7, promedioDiario: total / porDia.size, diasConRegistro: porDia.size, ultimoDia };
}
