import { Readable } from "node:stream";
import { obtenerEmpresa } from "../../../../../src/lib/portal-central";
import { actorDe, ESQUEMA_VALIDO, estadoDescarga, iniciarDescarga, reservarDescarga } from "../../../../../src/lib/respaldos";

/**
 * Descarga de la copia de un centro: /admin/respaldos/<empresaId>/descargar.
 *
 * El proxy ya exige la clave de /admin. Además:
 *  - con el candado cerrado (producción, o sin RESPALDOS_DESCARGA=1) responde
 *    404, como si la ruta no existiera;
 *  - el esquema sale siempre de la base central, nunca de la URL: lo único
 *    que se recibe es el id de la empresa;
 *  - una copia a la vez y como mucho 10 por hora por persona.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noEncontrado = () => new Response("No encontrado", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: { params: Promise<{ empresaId: string }> }) {
  if (!estadoDescarga().habilitada) return noEncontrado();

  const { empresaId } = await params;
  if (!/^\d{1,9}$/.test(empresaId)) return noEncontrado();
  const empresa = await obtenerEmpresa(Number(empresaId)).catch(() => null);
  if (!empresa || !ESQUEMA_VALIDO.test(empresa.esquema)) return noEncontrado();

  const actor = actorDe(request.headers.get("authorization"));
  const reserva = reservarDescarga(actor);
  if (!reserva.ok) {
    return new Response(reserva.motivo, {
      status: 429,
      headers: { "Retry-After": String(reserva.reintentarEn), "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  let descarga: Awaited<ReturnType<typeof iniciarDescarga>>;
  try {
    descarga = await iniciarDescarga(empresa, actor, reserva.liberar);
  } catch (e) {
    // No hubo conexión con el servidor de los centros: no salió ningún dato.
    reserva.liberar();
    console.error("[respaldos] no se pudo abrir la conexión:", e);
    return new Response("No se pudo conectar con la base del centro.", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new Response(Readable.toWeb(descarga.flujo) as unknown as ReadableStream<Uint8Array>, {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="${descarga.archivo}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
