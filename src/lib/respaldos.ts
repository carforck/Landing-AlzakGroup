import "server-only";
import { conAuditoria } from "./portal-central";
import {
  abrirConexionCapulmon,
  ESQUEMA_VALIDO,
  nombreArchivo,
  registrarRespaldo,
  volcarEsquema,
} from "./respaldos-volcado.mjs";

/**
 * Copias de seguridad desde el panel /admin.
 *
 * El volcado en sí vive en respaldos-volcado.mjs, compartido con el script
 * nocturno. Aquí va sólo lo propio del panel: el candado, el límite de
 * frecuencia, quién descarga y el registro en la base central.
 */

export { ESQUEMA_VALIDO, nombreArchivo };

/**
 * Candado de la descarga. Hacen falta las dos cosas:
 *
 *  1. `next dev`: mientras /admin entre con una sola clave compartida (HTTP
 *     Basic) no se puede saber quién bajó una copia con datos de pacientes,
 *     así que en producción no se ofrece. Se abrirá cuando haya login
 *     individual.
 *  2. RESPALDOS_DESCARGA=1 en el entorno: aun en local, alguien tiene que
 *     encenderla a propósito (está en .env.local).
 */
export function estadoDescarga(): { habilitada: boolean; motivo: string | null } {
  if (process.env.NODE_ENV !== "development") {
    return {
      habilitada: false,
      motivo: "La descarga está apagada en producción hasta que el panel tenga ingreso individual por persona.",
    };
  }
  if (process.env.RESPALDOS_DESCARGA !== "1") {
    return { habilitada: false, motivo: "La descarga está apagada: falta RESPALDOS_DESCARGA=1 en .env.local." };
  }
  return { habilitada: true, motivo: null };
}

/** Quién descarga, a partir de la clave HTTP Basic que ya validó el proxy. */
export function actorDe(authorization: string | null): string {
  const h = authorization ?? "";
  if (h.startsWith("Basic ")) {
    try {
      const [u] = Buffer.from(h.slice(6), "base64").toString().split(":");
      if (u) return `admin:${u}`;
    } catch {
      // cae al genérico
    }
  }
  return process.env.NODE_ENV === "development" ? "admin:local" : "admin";
}

/**
 * Límite simple en memoria: 10 descargas por hora por persona y una sola a la
 * vez en todo el servidor. El servidor de base de los centros es pequeño y
 * atiende las aplicaciones en uso; varias copias en paralelo lo cargarían.
 * En memoria basta mientras esto corra en un solo proceso (local).
 */
const POR_HORA = 10;
const estado = globalThis as unknown as { _respaldosLimite?: { marcas: Map<string, number[]>; enCurso: number } };
const limite = (estado._respaldosLimite ??= { marcas: new Map<string, number[]>(), enCurso: 0 });

export function reservarDescarga(actor: string): { ok: true; liberar: () => void } | { ok: false; motivo: string; reintentarEn: number } {
  const ahora = Date.now();
  const marcas = (limite.marcas.get(actor) ?? []).filter((t) => ahora - t < 3_600_000);
  if (limite.enCurso > 0) return { ok: false, motivo: "Ya hay una copia en curso. Espere a que termine.", reintentarEn: 30 };
  if (marcas.length >= POR_HORA) {
    const espera = Math.ceil((marcas[0] + 3_600_000 - ahora) / 1000);
    return { ok: false, motivo: `Límite de ${POR_HORA} descargas por hora alcanzado.`, reintentarEn: espera };
  }
  marcas.push(ahora);
  limite.marcas.set(actor, marcas);
  limite.enCurso++;
  let liberada = false;
  return {
    ok: true,
    liberar: () => {
      if (!liberada) limite.enCurso--;
      liberada = true;
    },
  };
}

type Empresa = { id: number; nombre: string; slug: string; esquema: string };

/**
 * Arranca la copia de una empresa y devuelve el flujo `.sql.gz`. Cuando el
 * flujo termina (o se corta), deja la fila en `respaldos` y el evento en
 * `auditoria`, juntos en una transacción.
 *
 * El registro se hace al final y no al inicio porque así lleva el tamaño y la
 * duración reales, y también queda si la descarga se interrumpe (estado
 * error). Sólo se perdería si el proceso de Node muere a mitad de la copia.
 */
export async function iniciarDescarga(empresa: Empresa, actor: string, alTerminar: () => void) {
  const conexion = await abrirConexionCapulmon();
  const inicio = Date.now();
  const { flujo, resultado } = volcarEsquema(conexion, empresa.esquema);

  resultado
    .then(
      (r) => ({ estado: "ok" as const, r, error: null }),
      (e: unknown) => ({ estado: "error" as const, r: null, error: motivoError(e) }),
    )
    .then(({ estado, r, error }) => {
      const duracionMs = Date.now() - inicio;
      return conAuditoria(async (c) => {
        await registrarRespaldo(c, {
          empresaId: empresa.id,
          esquema: empresa.esquema,
          origen: "descarga",
          duracionMs,
          estado,
          bytes: r?.bytes ?? null,
          tablas: r?.tablas ?? null,
          filas: r?.filas ?? null,
          error,
          actor,
        });
        return {
          resultado: null,
          evento: {
            actor,
            accion: "respaldo.descargar",
            objeto_tipo: "empresa",
            objeto_id: empresa.id,
            resumen:
              estado === "ok"
                ? `Descargó copia de seguridad de ${empresa.nombre} (${empresa.esquema})`
                : `Descarga de copia de ${empresa.nombre} interrumpida`,
            detalle: { esquema: empresa.esquema, estado, bytes: r?.bytes ?? null, tablas: r?.tablas ?? null, filas: r?.filas ?? null, duracion_ms: duracionMs, error },
          },
        };
      });
    })
    .catch((e) => console.error("[respaldos] no se pudo registrar la descarga:", e))
    .finally(alTerminar);

  return { flujo, archivo: nombreArchivo(empresa.slug, empresa.esquema) };
}

function motivoError(e: unknown): string {
  const codigo = (e as { code?: string })?.code;
  if (codigo === "ERR_STREAM_PREMATURE_CLOSE") return "Descarga interrumpida por el navegador.";
  return e instanceof Error ? e.message : String(e);
}
