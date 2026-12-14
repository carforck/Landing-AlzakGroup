import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { access } from "../../content/site";

/**
 * Las pantallas de ingreso siguen el interruptor de /acceso (`access.publicado`):
 * apagadas en producción hasta validar el despliegue, abiertas en `next dev`.
 */
export function exigirAccesoPublicado(): void {
  if (!access.publicado && process.env.NODE_ENV !== "development") notFound();
}

/**
 * Pantalla dividida de /acceso y de sus pasos (puente, recuperar, invitación,
 * selector de empresa): el formulario sobre fondo claro y, a su lado, el panel
 * de marca con la radiografía de la calculadora. Todas las pantallas de
 * ingreso se ven igual para que nadie dude de estar en el sitio correcto.
 *
 * La cabecera y el pie del sitio se ocultan en estas rutas (ver ChromeGate).
 */
export function MarcoAcceso({
  children,
  volver = { href: "/calculadora-cancer-pulmon", texto: access.back },
}: {
  children: ReactNode;
  volver?: { href: string; texto: string };
}) {
  return (
    <div className="grid min-h-[100svh] bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/*
        Columna del formulario. Va primero en el documento: en móvil es lo
        primero que se ve y en lectores de pantalla lo primero que se anuncia.
      */}
      <main className="flex min-w-0 flex-col px-5 py-5 sm:px-8 lg:px-12 lg:py-8 xl:px-16">
        {/*
          El botón de volver va en el flujo, en una barra propia sobre el
          formulario, y no flotando: flotante caía encima del logotipo en
          pantallas angostas. Área de 48 px, por encima del mínimo táctil de 44.
        */}
        <div className="flex">
          <Link
            href={volver.href}
            className="group -ml-2 inline-flex h-12 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft transition-colors duration-200 hover:bg-surface-muted hover:text-heading"
          >
            <ChevronLeft
              className="size-5 transition-transform duration-200 group-hover:-translate-x-0.5"
              strokeWidth={2.25}
            />
            {volver.texto}
          </Link>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center py-8 lg:py-10">{children}</div>
      </main>

      {/*
        Panel de marca. En escritorio ocupa media pantalla a la altura del
        visor (sticky) para que la radiografía no se corte al hacer scroll; en
        móvil queda debajo del formulario como una franja corta, porque ahí lo
        urgente es ingresar y la marca ya está en el logotipo.
      */}
      <section
        aria-label={access.panel.eyebrow}
        className="relative isolate min-w-0 overflow-hidden bg-[#0e262e] text-white lg:sticky lg:top-0 lg:h-[100svh]"
      >
        <Image
          src="/hero/calculadora-fondo.webp"
          alt=""
          fill
          sizes="(min-width: 1024px) 55vw, 100vw"
          quality={80}
          className="-z-10 object-cover object-right"
        />
        {/*
          Velo azul profundo, el mismo tono de la portada. Se oscurece hacia
          abajo y hacia la izquierda, donde va el texto, y deja respirar la
          radiografía arriba a la derecha.
        */}
        <div
          aria-hidden
          className="absolute inset-0 -z-10"
          style={{
            background:
              "linear-gradient(0deg, rgba(14,38,46,0.95) 0%, rgba(14,38,46,0.6) 45%, rgba(14,38,46,0.05) 100%), linear-gradient(90deg, rgba(14,38,46,0.5) 0%, rgba(14,38,46,0) 70%)",
          }}
        />

        <div className="flex h-full flex-col justify-end px-5 py-10 sm:px-8 lg:px-14 lg:py-14 xl:px-20">
          <p className="text-[0.6875rem] font-bold tracking-[0.2em] text-menta-300 uppercase">{access.panel.eyebrow}</p>
          <h2 className="display mt-4 max-w-xl text-[1.625rem] text-white sm:text-[2rem] lg:text-[2.75rem]">
            {access.panel.title}
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/75 lg:text-base">{access.panel.lead}</p>

          <ul className="mt-8 grid max-w-2xl gap-5 border-t border-white/15 pt-6 sm:grid-cols-3 sm:gap-6 lg:mt-10">
            {access.panel.facts.map((fact) => (
              <li key={fact.label} className="min-w-0">
                <p className="text-sm font-semibold text-menta-300">{fact.label}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-white/70">{fact.detail}</p>
              </li>
            ))}
          </ul>

          {/* Firma de autoría: discreta, al pie, como en las apps de CAPULMON. */}
          <p className="mt-8 text-[0.6875rem] leading-relaxed text-white/55 lg:mt-12">
            {access.credit.copyright} · {access.credit.place}. {access.credit.rights}.
          </p>
        </div>
      </section>
    </div>
  );
}
