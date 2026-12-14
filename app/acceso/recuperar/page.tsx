import type { Metadata } from "next";
import { exigirAccesoPublicado, MarcoAcceso } from "../../../src/components/acceso/MarcoAcceso";
import { FormRecuperar } from "../../../src/components/acceso/FormsCuenta";

export const metadata: Metadata = {
  title: "Recuperar contraseña",
  robots: { index: false, follow: false },
};

export default function RecuperarPage() {
  exigirAccesoPublicado();
  return (
    <MarcoAcceso volver={{ href: "/acceso", texto: "Volver al ingreso" }}>
      <FormRecuperar />
    </MarcoAcceso>
  );
}
