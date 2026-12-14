import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { ArrowRight, LogOut } from "lucide-react";
import { exigirAccesoPublicado, MarcoAcceso } from "../../../src/components/acceso/MarcoAcceso";
import { Encabezado } from "../../../src/components/acceso/piezas";
import { empresasActivas, empresasDeCuenta } from "../../../src/lib/ingreso-db";
import { ETIQUETA_ROL_EMPRESA } from "../../../src/lib/portal-roles";
import { leerCuenta } from "../../../src/lib/sesion";
import { empresaPorSlug } from "../../../src/tenants/config";
import { elegirEmpresa, salir } from "../actions";

export const metadata: Metadata = {
  title: "Elegir empresa",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Selector de empresa para quien tiene cuenta en varias, o es personal de
 * ALZAK (rol de plataforma). Sólo lista las empresas de la persona: la lista
 * completa de clientes no se muestra a quien no la necesita. La elección se
 * guarda en la sesión (servidor); la URL no decide nada.
 */
export default async function EmpresaPage() {
  exigirAccesoPublicado();
  const cuenta = await leerCuenta();
  if (!cuenta) redirect("/acceso");

  const opciones = (
    cuenta.rolPlataforma
      ? (await empresasActivas()).map((e) => ({ ...e, rol: null }))
      : await empresasDeCuenta(cuenta.usuarioId)
  ).filter((e) => empresaPorSlug(e.slug));

  return (
    <MarcoAcceso volver={{ href: cuenta.sesion ? `/portal/${cuenta.sesion.empresa}` : "/acceso", texto: cuenta.sesion ? "Volver al portal" : "Volver al ingreso" }}>
      <div className="w-full max-w-md">
        <Encabezado eyebrow="Portal CAPULMON" titulo="Elija la empresa">
          <p>
            Hola, {cuenta.nombre}. Tiene acceso a {opciones.length === 1 ? "una empresa" : `${opciones.length} empresas`}. Puede
            cambiar de empresa cuando quiera desde el menú del portal.
          </p>
        </Encabezado>

        {opciones.length ? (
          <ul className="mt-8 space-y-3">
            {opciones.map((e) => {
              const config = empresaPorSlug(e.slug)!;
              const actual = cuenta.sesion?.empresa === e.slug;
              return (
                <li key={e.slug}>
                  <form action={elegirEmpresa}>
                    <input type="hidden" name="empresa" value={e.slug} />
                    <button
                      type="submit"
                      className="group flex w-full min-w-0 items-center gap-4 rounded-2xl border border-hairline bg-surface p-4 text-left transition-colors hover:border-menta-400"
                    >
                      <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-white px-2">
                        <Image src={config.logoCorto ?? config.logo} alt="" className="max-h-9 w-auto object-contain" sizes="80px" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold break-words text-heading">{e.nombre}</span>
                        <span className="text-xs text-ink-soft">
                          {e.rol ? ETIQUETA_ROL_EMPRESA[e.rol] : "Personal ALZAK"}
                          {actual ? " · actual" : ""}
                        </span>
                      </span>
                      <ArrowRight className="size-5 shrink-0 text-ink-soft transition-transform group-hover:translate-x-0.5 group-hover:text-menta-600" />
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-8 rounded-xl bg-surface-muted p-4 text-sm text-ink-soft">
            Su cuenta no tiene empresas activas. Escriba al administrador de su empresa.
          </p>
        )}

        <form action={salir} className="mt-8 flex justify-center">
          <button type="submit" className="inline-flex min-h-10 items-center gap-2 text-sm text-ink-soft hover:text-heading">
            <LogOut className="size-4" strokeWidth={2} />
            Cerrar sesión
          </button>
        </form>
      </div>
    </MarcoAcceso>
  );
}
