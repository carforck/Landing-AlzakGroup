#!/usr/bin/env node
/**
 * Respaldo automático de las bases de los centros CAPULMON.
 *
 * Copia cada empresa activa que no sea de prueba (según la base central del
 * portal) a un `.sql.gz` en RESPALDOS_DIR, borra las copias propias más
 * viejas que la retención y deja una fila por centro en la tabla `respaldos`
 * de la base central, que es lo que muestra /admin/respaldos.
 *
 * Uso (desde la raíz del proyecto):
 *
 *   node --env-file=.env.local scripts/respaldo-nocturno.mjs
 *
 * Variables:
 *   CAPULMON_DB_HOST, CAPULMON_DB_PORT, CAPULMON_DB_USER, CAPULMON_DB_PASSWORD
 *       servidor de los centros (sólo se lee; la conexión va en READ ONLY).
 *   PORTAL_DB_HOST, PORTAL_DB_PORT, PORTAL_DB_USER, PORTAL_DB_PASSWORD, PORTAL_DB_NAME
 *       base central: lista de empresas y registro de cada copia.
 *   RESPALDOS_DIR               directorio de destino (por defecto ./respaldos-locales).
 *   RESPALDOS_RETENCION_DIAS    días que se guardan las copias (por defecto 30).
 *
 * Las copias tienen datos personales y de salud (Ley 1581): el directorio se
 * crea sólo para el usuario que corre el script (permisos 700, archivos 600).
 * No lo ponga en una carpeta sincronizada con la nube ni compartida.
 *
 * Programarlo (NO está programado en ningún sitio; hacerlo es decisión aparte):
 *
 *   cron, todos los días a las 2:00 (crontab -e del usuario que tiene el proyecto):
 *     0 2 * * * cd "/ruta/al/proyecto" && /usr/bin/node --env-file=.env.local scripts/respaldo-nocturno.mjs >> respaldos-locales/respaldo.log 2>&1
 *
 *   o un timer de systemd de usuario (~/.config/systemd/user/):
 *     respaldo-capulmon.service
 *       [Service]
 *       Type=oneshot
 *       WorkingDirectory=/ruta/al/proyecto
 *       ExecStart=/usr/bin/node --env-file=.env.local scripts/respaldo-nocturno.mjs
 *     respaldo-capulmon.timer
 *       [Timer]
 *       OnCalendar=*-*-* 02:00
 *       Persistent=true
 *       [Install]
 *       WantedBy=timers.target
 *     systemctl --user enable --now respaldo-capulmon.timer
 *
 * Sale con código 1 si algún centro falló, para que cron o systemd lo marquen.
 *
 * El volcado está en src/lib/respaldos-volcado.mjs, el mismo que usa la
 * descarga del panel: un solo código para las dos vías.
 */

import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, stat, unlink, chmod } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import mysql from "mysql2/promise";
import {
  abrirConexionCapulmon,
  ARCHIVO_PROPIO,
  ESQUEMA_VALIDO,
  nombreArchivo,
  registrarRespaldo,
  volcarEsquema,
} from "../src/lib/respaldos-volcado.mjs";

const ACTOR = "sistema:respaldo-nocturno";
const DIR = path.resolve(process.env.RESPALDOS_DIR || "./respaldos-locales");
const RETENCION_DIAS = (() => {
  const n = Number(process.env.RESPALDOS_RETENCION_DIAS || 30);
  // Mínimo un día: un valor 0 o negativo por error borraría la copia recién hecha.
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 30;
})();

const log = (...a) => console.log(new Date().toISOString(), ...a);

function conexionCentral() {
  const faltan = ["PORTAL_DB_HOST", "PORTAL_DB_USER", "PORTAL_DB_PASSWORD", "PORTAL_DB_NAME"].filter((k) => !process.env[k]);
  if (faltan.length) throw new Error(`Faltan variables de entorno: ${faltan.join(", ")}`);
  return mysql.createConnection({
    host: process.env.PORTAL_DB_HOST,
    port: Number(process.env.PORTAL_DB_PORT || 3306),
    user: process.env.PORTAL_DB_USER,
    password: process.env.PORTAL_DB_PASSWORD,
    database: process.env.PORTAL_DB_NAME,
    charset: "utf8mb4",
    dateStrings: true,
  });
}

/** Copia un centro a disco. Escribe en `.parcial` y renombra al final: un archivo `.sql.gz` siempre está completo. */
async function respaldar(empresa) {
  const archivo = nombreArchivo(empresa.slug, empresa.esquema);
  const destino = path.join(DIR, archivo);
  const parcial = `${destino}.parcial`;
  const conexion = await abrirConexionCapulmon();
  const { flujo, resultado } = volcarEsquema(conexion, empresa.esquema);
  try {
    await pipeline(flujo, createWriteStream(parcial, { mode: 0o600 }));
    const resumen = await resultado;
    await rename(parcial, destino);
    return { archivo, resumen };
  } catch (e) {
    await unlink(parcial).catch(() => {});
    throw e;
  }
}

/**
 * Borra las copias de un centro más viejas que la retención. Sólo toca
 * archivos con el nombre exacto que genera este script y de ese centro; nada
 * más del directorio. Se llama únicamente si la copia de hoy salió bien, así
 * un centro que falla varios días seguidos no se queda sin copias.
 */
async function aplicarRetencion(empresa) {
  const prefijo = nombreArchivo(empresa.slug, empresa.esquema).replace(/\d{8}-\d{4}\.sql\.gz$/, "");
  const limite = Date.now() - RETENCION_DIAS * 86_400_000;
  let borrados = 0;
  for (const nombre of await readdir(DIR)) {
    if (!ARCHIVO_PROPIO.test(nombre) || !nombre.startsWith(prefijo)) continue;
    const ruta = path.join(DIR, nombre);
    const info = await stat(ruta);
    if (info.isFile() && info.mtimeMs < limite) {
      await unlink(ruta);
      borrados++;
    }
  }
  return borrados;
}

async function main() {
  await mkdir(DIR, { recursive: true, mode: 0o700 });
  await chmod(DIR, 0o700);
  log(`Destino: ${DIR} (retención ${RETENCION_DIAS} días)`);

  const central = await conexionCentral();
  let fallos = 0;
  try {
    const [empresas] = await central.query(
      "SELECT id, slug, nombre, esquema FROM empresas WHERE activa = 1 AND prueba = 0 ORDER BY nombre",
    );
    if (!empresas.length) log("No hay empresas activas para respaldar.");

    // Una a una, nunca en paralelo: el servidor de los centros es pequeño.
    for (const empresa of empresas) {
      const inicio = Date.now();
      if (!ESQUEMA_VALIDO.test(empresa.esquema)) {
        fallos++;
        log(`ERROR ${empresa.slug}: esquema no válido`);
        await registrarRespaldo(central, {
          empresaId: empresa.id, esquema: String(empresa.esquema).slice(0, 64), origen: "automatico",
          duracionMs: 0, estado: "error", error: "Nombre de esquema no válido", actor: ACTOR,
        });
        continue;
      }
      try {
        const { archivo, resumen } = await respaldar(empresa);
        const borrados = await aplicarRetencion(empresa);
        await registrarRespaldo(central, {
          empresaId: empresa.id, esquema: empresa.esquema, origen: "automatico", duracionMs: Date.now() - inicio,
          estado: "ok", bytes: resumen.bytes, tablas: resumen.tablas, filas: resumen.filas, archivo, actor: ACTOR,
        });
        log(`ok ${empresa.slug} (${empresa.esquema}): ${archivo}, ${resumen.bytes} bytes, ${resumen.tablas} tablas, ${resumen.filas} filas, ${borrados} viejas borradas`);
      } catch (e) {
        fallos++;
        const mensaje = e instanceof Error ? e.message : String(e);
        log(`ERROR ${empresa.slug} (${empresa.esquema}): ${mensaje}`);
        await registrarRespaldo(central, {
          empresaId: empresa.id, esquema: empresa.esquema, origen: "automatico", duracionMs: Date.now() - inicio,
          estado: "error", error: mensaje, actor: ACTOR,
        }).catch((e2) => log(`ERROR registrando en la base central: ${e2 instanceof Error ? e2.message : e2}`));
      }
    }
  } finally {
    await central.end();
  }
  log(fallos ? `Terminado con ${fallos} fallo(s).` : "Terminado sin fallos.");
  process.exitCode = fallos ? 1 : 0;
}

main().catch((e) => {
  log(`ERROR general: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
