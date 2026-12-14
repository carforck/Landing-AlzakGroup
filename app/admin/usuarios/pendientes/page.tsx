import type { Metadata } from "next";
import Link from "next/link";
import { ErrorConsulta, SinConexion } from "../../../../src/components/admin/Avisos";
import { tarjeta } from "../../../../src/components/admin/estilos";
import { PendientesShiny, type Pendiente } from "../../../../src/components/PendientesShiny";
import { invitarPendienteAdmin } from "../../../../src/lib/admin-acciones";
import { pendientesShiny } from "../../../../src/lib/ingreso";
import { faltaConfiguracionCentral, listarEmpresas, type EmpresaFila } from "../../../../src/lib/portal-central";
import { ETIQUETA_ROL } from "../../../../src/tenants/config";

export const metadata: Metadata = {
  title: "Pendientes de migrar · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

/**
 * Usuarios de las apps de Shiny que aún no tienen cuenta en la plataforma
 * (no están en `origen_shiny`), empresa por empresa. Las bases de los
 * clientes sólo se LEEN: usuario, nombre y rol, nunca la clave.
 *
 * Cada persona puede migrarse sola (al entrar con su usuario viejo pasa por
 * el puente) o se la puede invitar desde aquí con su correo.
 */
export default async function PendientesPage() {
  const faltan = faltaConfiguracionCentral();
  if (faltan.length) return <SinConexion faltan={faltan} />;

  let empresas: EmpresaFila[] = [];
  let error: string | null = null;
  try {
    empresas = (await listarEmpresas()).filter((e) => e.activa);
  } catch (e) {
    error = e instanceof Error ? e.message : "Error desconocido";
  }
  // Una base de cliente caída no debe tumbar la página: esa empresa sale con su aviso.
  const listas = await Promise.all(empresas.map((e) => pendientesShiny(e.slug).catch((): Pendiente[] | null => null)));
  const total = listas.reduce((n, l) => n + (l?.length ?? 0), 0);

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-5xl">
        <p className="eyebrow">Usuarios</p>
        <h1 className="display mt-4 text-[2rem] sm:text-[2.5rem]">Pendientes de migrar</h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          {total} {total === 1 ? "persona sigue" : "personas siguen"} entrando con su usuario de la aplicación anterior. Al
          invitarla se crea su cuenta con el mismo rol (sa pasa a administrador y queda marcado para revisar) y le llega
          un enlace para elegir su contraseña. <Link href="/admin/usuarios" className="link-underline text-heading">Volver a usuarios</Link>
        </p>

        <div className="mt-8 space-y-6">
          {error ? <ErrorConsulta mensaje={error} /> : null}
          {empresas.map((e, i) => {
            const lista = listas[i];
            return (
              <section key={e.id} className={`${tarjeta} overflow-hidden`}>
                <h2 className="border-b border-hairline px-5 py-4 text-[15px] font-semibold text-heading sm:px-6">
                  {e.nombre} <span className="ml-1 font-normal text-ink-soft">{lista?.length ?? "?"}</span>
                </h2>
                {lista === null ? (
                  <p className="px-5 py-6 text-sm text-ink-soft sm:px-6">No se pudo consultar la base de esta empresa.</p>
                ) : (
                  <PendientesShiny
                    pendientes={lista}
                    accion={invitarPendienteAdmin}
                    ocultos={{ empresa_id: String(e.id) }}
                    estilo="admin"
                    etiquetaRol={ETIQUETA_ROL}
                  />
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
