import type { Metadata } from "next";
import Link from "next/link";
import { ErrorConsulta, SinConexion } from "../../../src/components/admin/Avisos";
import { pastillaInactiva, tarjeta } from "../../../src/components/admin/estilos";
import { fechaHora } from "../../../src/components/admin/HistorialCambios";
import { faltaConfiguracionCentral, listarAuditoria, type EventoAuditoria } from "../../../src/lib/portal-central";

export const metadata: Metadata = {
  title: "Auditoría · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

const TIPOS = [
  { v: "", t: "Todo" },
  { v: "empresa", t: "Empresas" },
  { v: "usuario", t: "Usuarios" },
  { v: "membresia", t: "Accesos" },
] as const;

function enlace(e: EventoAuditoria) {
  if (!e.objeto_id) return null;
  if (e.objeto_tipo === "usuario") return `/admin/usuarios/${e.objeto_id}`;
  if (e.objeto_tipo === "empresa") return `/admin/empresas/${e.objeto_id}`;
  const d = e.detalle as { usuario_id?: number } | null;
  return d?.usuario_id ? `/admin/usuarios/${d.usuario_id}` : null;
}

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const pedido = (await searchParams).tipo;
  const tipo = TIPOS.find((t) => t.v === pedido)?.v ?? "";
  const faltan = faltaConfiguracionCentral();
  let eventos: EventoAuditoria[] = [];
  let error: string | null = null;
  if (!faltan.length) {
    try {
      eventos = await listarAuditoria({ tipo: tipo || undefined, limite: 300 });
    } catch (e) {
      error = e instanceof Error ? e.message : "Error desconocido";
    }
  }

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-6xl">
        <p className="eyebrow">Sistema</p>
        <h1 className="display mt-4 text-[2rem] sm:text-[2.5rem]">Auditoría</h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          Cada cambio hecho desde este panel: quién, cuándo y qué. El registro no se puede editar ni borrar desde aquí.
        </p>

        <div className="mt-10">
          {faltan.length ? (
            <SinConexion faltan={faltan} />
          ) : error ? (
            <ErrorConsulta mensaje={error} />
          ) : (
            <>
              <nav className="mac-segmentado mb-5" aria-label="Filtrar por tipo">
                {TIPOS.map((t) => (
                  <Link
                    key={t.v}
                    href={t.v ? `/admin/auditoria?tipo=${t.v}` : "/admin/auditoria"}
                    aria-current={tipo === t.v ? "page" : undefined}
                    className="mac-segmento"
                  >
                    {t.t}
                  </Link>
                ))}
              </nav>
              <div className={`${tarjeta} overflow-x-auto`}>
                <table className="w-full min-w-[46rem] text-sm">
                  <thead>
                    <tr className="border-b border-hairline text-left">
                      {["Fecha", "Cambio", "Tipo", "Quién"].map((h) => (
                        <th key={h} className="px-5 py-4 text-xs font-semibold tracking-wide text-ink-soft uppercase">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {eventos.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-10 text-center text-ink-soft">
                          Aún no hay cambios registrados.
                        </td>
                      </tr>
                    ) : (
                      eventos.map((e) => {
                        const href = enlace(e);
                        return (
                          <tr key={e.id}>
                            <td className="px-5 py-3.5 whitespace-nowrap text-xs text-ink-soft tabular-nums">{fechaHora(e.fecha)}</td>
                            <td className="px-5 py-3.5 text-heading">
                              {href ? (
                                <Link href={href} className="link-underline">
                                  {e.resumen}
                                </Link>
                              ) : (
                                e.resumen
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <span className={pastillaInactiva}>{e.accion}</span>
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs text-ink-soft">{e.actor}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
