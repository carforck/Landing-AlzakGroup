import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ErrorConsulta, SinConexion } from "../../../src/components/admin/Avisos";
import { botonPrimario, pastilla, pastillaActiva, pastillaInactiva, tarjeta } from "../../../src/components/admin/estilos";
import { faltaConfiguracionCentral, listarEmpresas, type EmpresaFila } from "../../../src/lib/portal-central";

export const metadata: Metadata = {
  title: "Empresas · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function EmpresasPage() {
  const faltan = faltaConfiguracionCentral();
  let empresas: EmpresaFila[] = [];
  let error: string | null = null;
  if (!faltan.length) {
    try {
      empresas = await listarEmpresas();
    } catch (e) {
      error = e instanceof Error ? e.message : "Error desconocido";
    }
  }

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Sistema</p>
            <h1 className="display mt-4 text-[2rem] sm:text-[2.5rem]">Empresas</h1>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
              Los clientes con portal CAPULMON: su ruta, su base de datos, su marca y cuántas personas tienen acceso.
            </p>
          </div>
          {faltan.length || error ? null : (
            <Link href="/admin/empresas/nueva" className={`${botonPrimario} gap-2`}>
              <Plus className="size-4" strokeWidth={2.25} />
              Nueva empresa
            </Link>
          )}
        </div>

        <div className="mt-10">
          {faltan.length ? (
            <SinConexion faltan={faltan} />
          ) : error ? (
            <ErrorConsulta mensaje={error} />
          ) : (
            <div className={`${tarjeta} overflow-x-auto`}>
              <table className="w-full min-w-[46rem] text-sm">
                <thead>
                  <tr className="border-b border-hairline text-left">
                    {["Empresa", "Ruta", "Esquema", "Usuarios", "Estado"].map((h, i) => (
                      <th
                        key={h}
                        className={`px-5 py-4 text-xs font-semibold tracking-wide text-ink-soft uppercase ${i === 3 ? "text-right" : ""}`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {empresas.map((e) => (
                    <tr key={e.id} className="transition-colors hover:bg-surface-muted">
                      <td className="px-5 py-4">
                        <Link href={`/admin/empresas/${e.id}`} className="flex items-center gap-3 font-medium text-heading">
                          <span
                            aria-hidden
                            className="size-3.5 shrink-0 rounded-full ring-2 ring-white dark:ring-gris-800"
                            style={{ background: e.color_primario }}
                          />
                          <span className="link-underline">{e.nombre}</span>
                        </Link>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-ink-soft">/portal/{e.slug}</td>
                      <td className="px-5 py-4 font-mono text-xs text-ink-soft">{e.esquema}</td>
                      <td className="px-5 py-4 text-right tabular-nums text-heading">
                        <Link href={`/admin/usuarios?empresa=${e.id}`} className="link-underline">
                          {e.usuarios ?? 0}
                        </Link>
                      </td>
                      <td className="px-5 py-4">
                        <span className="flex flex-wrap gap-1.5">
                          <span className={e.activa ? pastillaActiva : pastillaInactiva}>{e.activa ? "Activa" : "Inactiva"}</span>
                          {e.prueba ? <span className={`${pastilla} bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200`}>Prueba</span> : null}
                          {e.escritura ? <span className={pastillaInactiva}>Escritura</span> : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
