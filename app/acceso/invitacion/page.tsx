import type { Metadata } from "next";
import Link from "next/link";
import { exigirAccesoPublicado, MarcoAcceso } from "../../../src/components/acceso/MarcoAcceso";
import { FormInvitacion } from "../../../src/components/acceso/FormsCuenta";
import { Encabezado } from "../../../src/components/acceso/piezas";
import { MIN_CLAVE, validarTokenCuenta } from "../../../src/lib/ingreso";

export const metadata: Metadata = {
  title: "Activar cuenta",
  robots: { index: false, follow: false },
  // El token va en la URL: que no viaje como Referer a ningún otro sitio.
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

export default async function InvitacionPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  exigirAccesoPublicado();
  const { token } = await searchParams;
  const v = await validarTokenCuenta(token, "invitar").catch(() => null);

  return (
    <MarcoAcceso volver={{ href: "/acceso", texto: "Ir al ingreso" }}>
      {v && token ? (
        <FormInvitacion token={token} correo={v.cuenta.correo} nombre={v.cuenta.nombre} minimo={MIN_CLAVE} />
      ) : (
        <div className="w-full max-w-md">
          <Encabezado eyebrow="Invitación" titulo="La invitación no es válida">
            <p>
              Puede que ya la haya usado, que haya vencido (dura 72 horas) o que le hayan enviado una más reciente. Pida
              al administrador de su empresa que se la reenvíe.
            </p>
            <p>Si ya activó su cuenta, ingrese con su correo.</p>
          </Encabezado>
          <Link href="/acceso" className="btn mt-8 h-12 w-full justify-center bg-menta-800 text-white hover:bg-menta-700">
            Ir al ingreso
          </Link>
        </div>
      )}
    </MarcoAcceso>
  );
}
