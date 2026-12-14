import type { Metadata } from "next";
import { SinConexion } from "../../../../src/components/admin/Avisos";
import { FormEmpresa } from "../../../../src/components/admin/FormEmpresa";
import { faltaConfiguracionCentral } from "../../../../src/lib/portal-central";

export const metadata: Metadata = {
  title: "Nueva empresa · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default function NuevaEmpresaPage() {
  const faltan = faltaConfiguracionCentral();
  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-4xl">
        <h1 className="display">Nueva empresa</h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          Registra al cliente en la plataforma. Su base de datos debe existir ya en el servidor con la estructura de
          CAPULMON; aquí solo se indica cuál es.
        </p>
        <div className="mt-7">{faltan.length ? <SinConexion faltan={faltan} /> : <FormEmpresa />}</div>
      </div>
    </div>
  );
}
