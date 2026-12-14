import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { MarcoAcceso } from "../../src/components/acceso/MarcoAcceso";
import { LoginForm } from "../../src/components/LoginForm";
import { access } from "../../src/content/site";

export const metadata: Metadata = {
  title: "Acceso al aplicativo",
  description:
    "Acceso institucional a la calculadora de riesgo de cáncer de pulmón de ALZAK.",
  alternates: { canonical: access.href },
  // Una pantalla de ingreso no aporta nada en buscadores y sí revela superficie.
  robots: { index: false, follow: false },
};

/** Avisos que otras pantallas dejan al volver aquí. Sólo textos fijos: nada de la URL se pinta tal cual. */
const AVISOS: Record<string, string> = {
  "clave-restablecida": "Su contraseña se cambió y se cerraron sus sesiones abiertas. Ingrese con la nueva.",
  "sesiones-cerradas": "Se cerró su sesión en todos los dispositivos.",
};

export default async function AccesoPage({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  // Apagado hasta validar el despliegue: ver `access.publicado`. En `next dev`
  // se deja abierto para revisarlo en local; `next build` fija NODE_ENV en
  // production, así que en el sitio publicado sigue respondiendo 404.
  if (!access.publicado && process.env.NODE_ENV !== "development") notFound();
  const aviso = AVISOS[(await searchParams).aviso ?? ""] ?? null;

  return (
    <MarcoAcceso>
      <LoginForm aviso={aviso} />

      {/*
        Aviso de habeas data. Fuera del formulario y siempre visible, no
        detrás de una casilla: la Ley 1581 pide informar la finalidad del
        tratamiento ANTES de recoger el dato, no después.
      */}
      <aside className="mt-8 w-full max-w-md border-t border-hairline pt-6">
        <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-menta-700 uppercase dark:text-menta-300">
          <ShieldCheck className="size-3.5" strokeWidth={2.5} />
          {access.habeas.title}
        </p>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft dark:text-body">{access.habeas.body}</p>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft">{access.habeas.rights}</p>
        <Link
          href={access.habeas.linkHref}
          className="mt-4 inline-block text-xs font-medium text-menta-700 hover:underline dark:text-menta-300"
        >
          {access.habeas.linkLabel}
        </Link>
      </aside>
    </MarcoAcceso>
  );
}
