import type { Metadata } from "next";
import { ErrorConsulta, SinConexion } from "../../../../src/components/admin/Avisos";
import { FormUsuario, type OpcionEmpresa } from "../../../../src/components/admin/FormUsuario";
import { faltaConfiguracionCentral, listarEmpresas } from "../../../../src/lib/portal-central";

export const metadata: Metadata = {
  title: "Nuevo usuario · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function NuevoUsuarioPage({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const pedida = Number((await searchParams).empresa) || undefined;
  const faltan = faltaConfiguracionCentral();
  let empresas: OpcionEmpresa[] = [];
  let error: string | null = null;
  if (!faltan.length) {
    try {
      empresas = (await listarEmpresas()).map((e) => ({ id: e.id, nombre: e.nombre, activa: e.activa }));
    } catch (e) {
      error = e instanceof Error ? e.message : "Error desconocido";
    }
  }

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-4xl">
        <h1 className="display">Nuevo usuario</h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          La persona recibe una invitación en su correo para elegir su contraseña (vence en 72 horas). Si trabaja en
          varias empresas, asigne aquí la primera y agregue las demás desde su ficha.
        </p>
        <div className="mt-7">
          {faltan.length ? <SinConexion faltan={faltan} /> : error ? <ErrorConsulta mensaje={error} /> : <FormUsuario empresas={empresas} empresaInicial={empresas.some((e) => e.id === pedida && e.activa) ? pedida : undefined} />}
        </div>
      </div>
    </div>
  );
}
