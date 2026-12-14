import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { ErrorConsulta, SinConexion } from "../../../src/components/admin/Avisos";
import { botonPrimario, botonSecundario, campo, pastilla, pastillaActiva, pastillaInactiva, tarjeta } from "../../../src/components/admin/estilos";
import {
  ETIQUETA_ROL_EMPRESA,
  ETIQUETA_ROL_PLATAFORMA,
  faltaConfiguracionCentral,
  listarEmpresas,
  listarUsuarios,
  type EmpresaFila,
  type UsuarioListado,
} from "../../../src/lib/portal-central";

export const metadata: Metadata = {
  title: "Usuarios · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function UsuariosPage({ searchParams }: { searchParams: Promise<{ empresa?: string; q?: string }> }) {
  const sp = await searchParams;
  const empresaId = Number(sp.empresa) || undefined;
  const q = sp.q?.trim().slice(0, 100) || undefined;

  const faltan = faltaConfiguracionCentral();
  let usuarios: UsuarioListado[] = [];
  let empresas: EmpresaFila[] = [];
  let error: string | null = null;
  if (!faltan.length) {
    try {
      [usuarios, empresas] = await Promise.all([listarUsuarios({ empresaId, q }), listarEmpresas()]);
    } catch (e) {
      error = e instanceof Error ? e.message : "Error desconocido";
    }
  }
  const empresaFiltro = empresas.find((e) => e.id === empresaId);

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Sistema</p>
            <h1 className="display mt-4 text-[2rem] sm:text-[2.5rem]">Usuarios</h1>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
              Todas las personas con acceso al portal. Cada una entra con su correo y ve solo las empresas que tiene
              asignadas, con el rol de cada una.
            </p>
          </div>
          {faltan.length || error ? null : (
            <div className="flex flex-wrap gap-3">
              {/* Usuarios de Shiny que aún no pasaron al ingreso por correo. */}
              <Link href="/admin/usuarios/pendientes" className={botonSecundario}>
                Pendientes de migrar
              </Link>
              <Link href="/admin/usuarios/nuevo" className={`${botonPrimario} gap-2`}>
                <Plus className="size-4" strokeWidth={2.25} />
                Nuevo usuario
              </Link>
            </div>
          )}
        </div>

        <div className="mt-10">
          {faltan.length ? (
            <SinConexion faltan={faltan} />
          ) : error ? (
            <ErrorConsulta mensaje={error} />
          ) : (
            <>
              <form className="mb-5 flex flex-wrap items-center gap-3" role="search">
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
                  <input
                    name="q"
                    defaultValue={q}
                    placeholder="Buscar por nombre o correo"
                    aria-label="Buscar"
                    className={`${campo} border-[#d2d2d7] pl-9`}
                  />
                </div>
                <select name="empresa" defaultValue={empresaId ?? ""} aria-label="Empresa" className={`${campo} border-[#d2d2d7] w-full sm:w-56`}>
                  <option value="">Todas las empresas</option>
                  {empresas.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre}
                    </option>
                  ))}
                </select>
                <button type="submit" className={botonSecundario}>
                  Filtrar
                </button>
                {q || empresaId ? (
                  <Link href="/admin/usuarios" className="text-sm text-ink-soft hover:text-heading">
                    Quitar filtros
                  </Link>
                ) : null}
              </form>

              <div className={`${tarjeta} overflow-x-auto`}>
                <table className="w-full min-w-[46rem] text-sm">
                  <thead>
                    <tr className="border-b border-hairline text-left">
                      {["Persona", "Empresas y rol", "Estado"].map((h) => (
                        <th key={h} className="px-5 py-4 text-xs font-semibold tracking-wide text-ink-soft uppercase">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {usuarios.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="p-10 text-center text-ink-soft">
                          {q || empresaFiltro
                            ? `No hay usuarios${empresaFiltro ? ` en ${empresaFiltro.nombre}` : ""}${q ? ` que coincidan con «${q}»` : ""}.`
                            : "Aún no hay usuarios. Cree el primero con «Nuevo usuario»."}
                        </td>
                      </tr>
                    ) : (
                      usuarios.map((u) => (
                        <tr key={u.id} className="transition-colors hover:bg-surface-muted">
                          <td className="px-5 py-4">
                            <Link href={`/admin/usuarios/${u.id}`} className="font-medium text-heading">
                              <span className="link-underline">{u.nombre}</span>
                            </Link>
                            <p className="mt-0.5 text-xs text-ink-soft">{u.correo}</p>
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex flex-wrap gap-1.5">
                              {u.rol_plataforma ? (
                                <span className={`${pastilla} bg-menta-800 text-white`}>{ETIQUETA_ROL_PLATAFORMA[u.rol_plataforma]}</span>
                              ) : null}
                              {u.membresias.map((m) => (
                                <span key={m.empresa} className={pastillaInactiva}>
                                  {m.empresa} · {ETIQUETA_ROL_EMPRESA[m.rol]}
                                </span>
                              ))}
                              {!u.rol_plataforma && !u.membresias.length ? (
                                <span className="text-xs text-riesgo-alto">Sin empresa asignada</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span className="flex flex-wrap gap-1.5">
                              <span className={u.activo ? pastillaActiva : pastillaInactiva}>{u.activo ? "Activo" : "Inactivo"}</span>
                              {u.activo && !u.tiene_clave ? <span className={pastillaInactiva}>Invitación pendiente</span> : null}
                              {u.activo && u.tiene_clave && u.debe_cambiar_clave ? <span className={pastillaInactiva}>Clave temporal</span> : null}
                            </span>
                          </td>
                        </tr>
                      ))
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
