import { ChevronDown } from "lucide-react";
import { PendientesShiny, type Pendiente } from "../../../../src/components/PendientesShiny";
import { GestionUsuarios, type MiembroVista } from "../../../../src/components/portal/GestionUsuarios";
import { pendientesShiny } from "../../../../src/lib/ingreso";
import { invitarPendientePortal } from "../../../../src/lib/portal-usuarios-acciones";
import {
  faltaConfiguracionCentral,
  miembrosParaPortal,
  obtenerEmpresaPorSlug,
  type MiembroPortal,
} from "../../../../src/lib/portal-central";
import { listarUsuarios, type UsuarioEmpresa } from "../../../../src/lib/portal-db";
import { exigirSesion } from "../../../../src/lib/sesion";
import { ETIQUETA_ROL, type Rol } from "../../../../src/tenants/config";

export const dynamic = "force-dynamic";

/**
 * Personas con acceso a la empresa. Se gestionan en la base central de ALZAK
 * (alzak_portal), nunca en la base del cliente: el administrador de la
 * empresa puede agregar, cambiar el rol y quitar el acceso, y sólo sobre su
 * propia empresa. Las acciones vuelven a comprobar sesión y permiso.
 *
 * Debajo queda, de consulta, la tabla `users` de la aplicación anterior
 * (Shiny). Nunca se pide la columna `pwd`.
 */
export default async function UsuariosPage({ params }: { params: Promise<{ empresa: string }> }) {
  const { empresa: slug } = await params;
  const { sesion, empresa } = await exigirSesion(slug, "usuarios");

  // Base central y base del cliente por separado: si una falla, la otra se sigue viendo.
  const [central, anteriores, pendientes] = await Promise.all([
    (async (): Promise<{ error: string } | { miembros: MiembroPortal[] }> => {
      const faltan = faltaConfiguracionCentral();
      if (faltan.length) return { error: "La base central no está configurada." };
      try {
        const fila = await obtenerEmpresaPorSlug(empresa.slug);
        if (!fila) return { error: "Esta empresa aún no está registrada en la base central. Escriba a soporte de ALZAK." };
        if (!fila.activa) return { error: "Esta empresa está desactivada en la base central." };
        return { miembros: await miembrosParaPortal(fila.id) };
      } catch {
        return { error: "No se pudo consultar la base central. Intente de nuevo en unos minutos." };
      }
    })(),
    listarUsuarios(empresa).catch((): UsuarioEmpresa[] | null => null),
    faltaConfiguracionCentral().length ? null : pendientesShiny(empresa.slug).catch((): Pendiente[] | null => null),
  ]);

  const yo = (sesion.correo ?? sesion.usuario).trim().toLowerCase();
  const miembros: MiembroVista[] | null =
    "miembros" in central
      ? central.miembros.map((m) => ({
          id: m.id,
          nombre: m.nombre,
          correo: m.correo,
          rol: m.rol,
          activo: m.activo,
          debeCambiarClave: m.debe_cambiar_clave,
          tieneClave: m.tiene_clave,
          gestionable: m.gestionable,
          esYo: m.correo === yo,
        }))
      : null;

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
      <p className="text-sm text-ink-soft">{empresa.nombre}</p>
      <h1 className="display mt-1 text-[1.9rem]">Usuarios</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
        Personas con acceso al portal de {empresa.nombre}. Puede agregar personas, cambiar su rol o quitarles el
        acceso. Cada cambio queda registrado.
      </p>

      <div className="mt-6">
        {miembros ? (
          <GestionUsuarios slug={empresa.slug} miembros={miembros} />
        ) : (
          <p role="alert" className="rounded-2xl border border-hairline bg-surface p-6 text-sm text-heading">
            {"error" in central ? central.error : null}
          </p>
        )}
      </div>

      {/*
        Pendientes de migrar: cuentas de Shiny de esta empresa que aún no
        pasaron al ingreso por correo. Pueden hacerlo solas (al entrar con su
        usuario viejo pasan por el puente) o el administrador las invita aquí.
      */}
      {miembros && pendientes ? (
        <section aria-labelledby="pendientes" className="mt-8 overflow-hidden rounded-2xl border border-hairline bg-surface">
          <div className="border-b border-hairline px-5 py-4 sm:px-6">
            <h2 id="pendientes" className="font-semibold text-heading">
              Pendientes de migrar <span className="ml-1 font-normal text-ink-soft">{pendientes.length}</span>
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
              Personas que aún entran con su usuario de la aplicación anterior. Al ingresar con él se les pedirá su correo;
              también puede invitarlas aquí: se crea su cuenta con el mismo rol y les llega un enlace para elegir contraseña.
            </p>
          </div>
          <PendientesShiny
            pendientes={pendientes}
            accion={invitarPendientePortal}
            ocultos={{ empresa: empresa.slug }}
            estilo="portal"
            etiquetaRol={ETIQUETA_ROL}
          />
        </section>
      ) : null}

      <details className="group mt-8 overflow-hidden rounded-2xl border border-hairline bg-surface">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-medium text-heading sm:px-6 [&::-webkit-details-marker]:hidden">
          <span>
            Usuarios de la aplicación anterior (solo lectura)
            {anteriores ? <span className="ml-2 font-normal text-ink-soft">{anteriores.length}</span> : null}
          </span>
          <ChevronDown className="size-4 shrink-0 text-ink-soft transition-transform group-open:rotate-180" strokeWidth={2} />
        </summary>
        <div className="border-t border-hairline">
          <p className="px-5 py-3 text-xs leading-relaxed text-ink-soft sm:px-6">
            Cuentas de la aplicación actual en Shiny, como referencia. No se modifican desde aquí.
          </p>
          {anteriores === null ? (
            <p className="px-5 pb-4 text-sm text-ink-soft sm:px-6">No se pudo consultar la base de la empresa.</p>
          ) : (
            <>
              {/* Móvil: una tarjeta por cuenta, sin tabla ancha. */}
              <ul className="divide-y divide-hairline border-t border-hairline md:hidden">
                {anteriores.map((u) => (
                  <li key={u.usuario} className="px-5 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 font-medium break-all text-heading">{u.usuario}</p>
                      <RolShiny rol={u.rol} />
                    </div>
                    {empresa.usuariosConFicha && (u.nombre || u.institucion || u.area) ? (
                      <p className="mt-0.5 text-xs text-ink-soft">
                        {[u.nombre, u.institucion, u.area].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto border-t border-hairline md:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-muted text-xs text-ink-soft">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-medium">Usuario</th>
                      {empresa.usuariosConFicha ? (
                        <>
                          <th scope="col" className="px-5 py-3 font-medium">Nombre</th>
                          <th scope="col" className="px-5 py-3 font-medium">Institución</th>
                          <th scope="col" className="px-5 py-3 font-medium">Área</th>
                        </>
                      ) : null}
                      <th scope="col" className="px-5 py-3 font-medium">Rol</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {anteriores.map((u) => (
                      <tr key={u.usuario}>
                        <td className="px-5 py-3 font-medium text-heading">{u.usuario}</td>
                        {empresa.usuariosConFicha ? (
                          <>
                            <td className="px-5 py-3 text-heading">{u.nombre ?? ""}</td>
                            <td className="px-5 py-3 text-ink-soft">{u.institucion ?? ""}</td>
                            <td className="px-5 py-3 text-ink-soft">{u.area ?? ""}</td>
                          </>
                        ) : null}
                        <td className="px-5 py-3">
                          <RolShiny rol={u.rol} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </details>
    </main>
  );
}

function RolShiny({ rol }: { rol: string }) {
  return (
    <span className="shrink-0 rounded-full bg-[var(--t-suave)] px-2.5 py-0.5 text-xs font-medium text-[var(--t-profundo)]">
      {ETIQUETA_ROL[rol as Rol] ?? rol}
    </span>
  );
}
