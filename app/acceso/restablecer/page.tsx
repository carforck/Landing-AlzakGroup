import type { Metadata } from "next";
import Link from "next/link";
import { exigirAccesoPublicado, MarcoAcceso } from "../../../src/components/acceso/MarcoAcceso";
import { FormRestablecer } from "../../../src/components/acceso/FormsCuenta";
import { Encabezado } from "../../../src/components/acceso/piezas";
import { MIN_CLAVE, validarTokenCuenta } from "../../../src/lib/ingreso";

export const metadata: Metadata = {
  title: "Elegir contraseña nueva",
  robots: { index: false, follow: false },
  // El token va en la URL: que no viaje como Referer a ningún otro sitio.
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

export default async function RestablecerPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  exigirAccesoPublicado();
  const { token } = await searchParams;
  const v = await validarTokenCuenta(token, "recuperar").catch(() => null);

  return (
    <MarcoAcceso volver={{ href: "/acceso", texto: "Volver al ingreso" }}>
      {v && token ? (
        <FormRestablecer token={token} correo={v.cuenta.correo} minimo={MIN_CLAVE} />
      ) : (
        <div className="w-full max-w-md">
          <Encabezado eyebrow="Recuperar contraseña" titulo="El enlace no es válido">
            <p>Puede que ya se haya usado, que haya vencido (dura 30 minutos) o que se haya pedido uno más reciente.</p>
          </Encabezado>
          <Link href="/acceso/recuperar" className="btn mt-8 h-12 w-full justify-center bg-menta-800 text-white hover:bg-menta-700">
            Pedir un enlace nuevo
          </Link>
        </div>
      )}
    </MarcoAcceso>
  );
}
