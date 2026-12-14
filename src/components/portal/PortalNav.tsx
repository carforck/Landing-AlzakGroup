"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeftRight,
  ClipboardList,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Table2,
  UserRound,
  Users,
  X,
} from "lucide-react";

const ICONOS = {
  tablero: LayoutDashboard,
  registros: Table2,
  encuesta: ClipboardList,
  usuarios: Users,
  perfil: UserRound,
  acerca: Info,
} as const;

type Entrada = { href: string; etiqueta: string; icono: keyof typeof ICONOS };

// ── Preferencia de barra plegada, en localStorage (sólo comodidad) ────────
// Misma idea que el AdminShell: una tienda mínima leída con
// useSyncExternalStore. El servidor siempre responde "desplegada", así el HTML
// inicial coincide con la primera pasada del cliente y no hay desajuste de
// hidratación; justo después React lee la preferencia real y la aplica.
const CLAVE_PLEGADO = "portal-barra-plegada";
const oyentes = new Set<() => void>();

function leerPlegado(): boolean {
  try {
    return localStorage.getItem(CLAVE_PLEGADO) === "1";
  } catch {
    return false;
  }
}

function guardarPlegado(v: boolean) {
  try {
    localStorage.setItem(CLAVE_PLEGADO, v ? "1" : "0");
  } catch {
    // Sin almacenamiento (ventana privada): la preferencia dura la visita.
  }
  oyentes.forEach((f) => f());
}

function suscribir(f: () => void) {
  oyentes.add(f);
  // Otra pestaña del mismo portal cambió la preferencia: seguirla.
  const alCambiar = (e: StorageEvent) => {
    if (e.key === CLAVE_PLEGADO) f();
  };
  window.addEventListener("storage", alCambiar);
  return () => {
    oyentes.delete(f);
    window.removeEventListener("storage", alCambiar);
  };
}

const servidorDesplegada = () => false;

// La encuesta es un formulario largo: ahí la barra estorba y se pliega sola.
const RUTA_ENCUESTA = /^\/portal\/[^/]+\/encuesta(\/|$)/;

// Palabras que describen el tipo de entidad y no la marca: con ellas la
// inicial de "EPS SURA" sería una E, que no identifica a nadie.
const GENERICAS = new Set(["eps", "ips", "clínica", "clinica"]);

function inicialDe(empresa: string): string {
  const palabras = empresa.split(/\s+/).filter(Boolean);
  const marca = palabras.find((p) => !GENERICAS.has(p.toLowerCase())) ?? palabras[0] ?? "";
  return marca.charAt(0).toUpperCase();
}

function inicialesDe(nombre: string): string {
  const partes = nombre.split(/\s+/).filter(Boolean);
  return ((partes[0]?.charAt(0) ?? "") + (partes[1]?.charAt(0) ?? "")).toUpperCase() || "?";
}

/**
 * Barra lateral del portal de una empresa.
 *
 * El logotipo va sobre una placa blanca y no directamente sobre el color de
 * marca: los cinco logotipos están dibujados para fondo claro y varios llevan
 * el mismo azul que su barra, así que sobre ella desaparecerían.
 *
 * En escritorio se puede plegar a una franja de íconos y recuerda cómo se
 * dejó. En la encuesta entra en "modo enfoque": se pliega sola sin tocar la
 * preferencia guardada, y si el usuario la abre ahí se respeta hasta que salga.
 *
 * Recibe ya filtradas las entradas que el rol puede ver. Lo que no aparece
 * aquí tampoco se sirve: cada página vuelve a comprobar el permiso.
 */
export function PortalNav({
  logo,
  empresa,
  usuario,
  rol,
  entradas,
  perfil,
  salir,
  cambiarEmpresa = false,
}: {
  logo: { src: string; ancho: number; alto: number };
  empresa: string;
  usuario: string;
  rol: string;
  entradas: Entrada[];
  /** Ruta de "Mi perfil": el bloque de la persona al pie lleva ahí. */
  perfil: string;
  salir: () => Promise<void>;
  /** Equipo ALZAK o cuenta con varias empresas: puede volver al selector de empresas. */
  cambiarEmpresa?: boolean;
}) {
  const pathname = usePathname();
  const [abierto, setAbierto] = useState(false);
  const preferencia = useSyncExternalStore(suscribir, leerPlegado, servidorDesplegada);

  // Decisión manual tomada dentro de la encuesta (null = ninguna). Vive en
  // memoria y no en localStorage porque sólo vale para esta visita a la ruta.
  const [enfoqueManual, setEnfoqueManual] = useState<boolean | null>(null);
  const [rutaPrevia, setRutaPrevia] = useState(pathname);
  if (rutaPrevia !== pathname) {
    // Ajuste durante el render (patrón recomendado por React frente a un
    // efecto): al cambiar de ruta se olvida la decisión tomada en la encuesta,
    // así al volver a entrar se pliega otra vez.
    setRutaPrevia(pathname);
    setEnfoqueManual(null);
  }

  const enEncuesta = RUTA_ENCUESTA.test(pathname);
  const plegado = enEncuesta ? (enfoqueManual ?? true) : preferencia;

  const alternar = () => {
    if (enEncuesta) setEnfoqueManual(!plegado);
    else guardarPlegado(!plegado);
  };

  // Móvil: deslizar desde el borde izquierdo abre el menú y hacia la
  // izquierda lo cierra, como en el panel de administración.
  const toque = useRef<{ x: number; y: number; borde: boolean } | null>(null);
  useEffect(() => {
    const inicio = (e: TouchEvent) => {
      const t = e.touches[0];
      toque.current = { x: t.clientX, y: t.clientY, borde: t.clientX < 24 };
    };
    const fin = (e: TouchEvent) => {
      const i = toque.current;
      toque.current = null;
      if (!i || window.innerWidth >= 1024) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - i.x;
      if (Math.abs(t.clientY - i.y) > 60) return;
      if (i.borde && dx > 60) setAbierto(true);
      else if (dx < -60) setAbierto(false);
    };
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierto(false);
    };
    window.addEventListener("touchstart", inicio, { passive: true });
    window.addEventListener("touchend", fin, { passive: true });
    window.addEventListener("keydown", alPulsar);
    return () => {
      window.removeEventListener("touchstart", inicio);
      window.removeEventListener("touchend", fin);
      window.removeEventListener("keydown", alPulsar);
    };
  }, []);

  // Todas las variantes plegadas llevan prefijo `lg:`: el mismo contenido se
  // usa en el panel móvil, que siempre se ve completo.
  const p = (clases: string) => (plegado ? clases : "");
  const etiquetaBoton = plegado ? "Mostrar barra lateral" : "Ocultar barra lateral";

  const botonPlegar = (
    <button
      type="button"
      onClick={alternar}
      aria-label={etiquetaBoton}
      aria-expanded={!plegado}
      title={etiquetaBoton}
      className="hidden size-9 shrink-0 items-center justify-center rounded-lg text-white/75 transition-colors duration-200 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white lg:inline-flex"
    >
      <PanelLeft className="size-[18px]" strokeWidth={2} />
    </button>
  );

  const contenido = (
    <div className="flex h-full flex-col">
      {/* En el panel móvil se baja la placa para que la X de cerrar (blanca) no
          quede encima del fondo blanco del logo, donde no se veía. */}
      <div className={`px-5 pt-14 pb-5 lg:pt-6 ${p("lg:px-3")}`}>
        <div className={`flex h-20 items-center justify-center rounded-2xl bg-white px-4 ${p("lg:hidden")}`}>
          <Image
            src={logo.src}
            alt={empresa}
            width={logo.ancho}
            height={logo.alto}
            className="max-h-14 w-auto object-contain"
            priority
          />
        </div>
        {plegado ? (
          // Versión compacta del logo: los logotipos son apaisados y a 3rem de
          // ancho no se leen, la inicial sobre el color de marca sí.
          <div
            role="img"
            aria-label={empresa}
            title={empresa}
            className="mx-auto hidden size-11 items-center justify-center rounded-xl bg-[var(--t-primario)] text-lg font-bold text-white ring-2 ring-white/25 lg:flex"
          >
            {inicialDe(empresa)}
          </div>
        ) : null}
        <div className={`mt-5 flex items-start justify-between gap-2 ${p("lg:mt-4 lg:justify-center")}`}>
          <div className={`min-w-0 ${p("lg:hidden")}`}>
            <p className="text-[0.65rem] font-semibold tracking-[0.18em] whitespace-nowrap text-[var(--t-acento)] uppercase">
              Calculadora de riesgo
            </p>
            <p className="mt-1 text-sm font-semibold whitespace-nowrap text-white">Cáncer de pulmón</p>
          </div>
          {botonPlegar}
        </div>
      </div>

      <nav className={`flex-1 overflow-x-hidden overflow-y-auto px-3 ${p("lg:px-2.5")}`} aria-label="Secciones del portal">
        <ul className="space-y-0.5">
          {entradas.map((e) => {
            const Icono = ICONOS[e.icono];
            const activo = pathname === e.href;
            return (
              <li key={e.href}>
                <Link
                  href={e.href}
                  onClick={() => setAbierto(false)}
                  aria-current={activo ? "page" : undefined}
                  title={plegado ? e.etiqueta : undefined}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm whitespace-nowrap transition-colors duration-200 ${p(
                    "lg:justify-center lg:px-0",
                  )} ${
                    activo
                      ? "bg-white/15 font-semibold text-white"
                      : "text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icono className="size-4 shrink-0" strokeWidth={2} />
                  <span className={p("lg:sr-only")}>{e.etiqueta}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={`border-t border-white/10 px-5 py-5 ${p("lg:px-2.5")}`}>
        {/* Nombre y rol llevan a "Mi perfil", como en la mayoría de aplicaciones. */}
        <Link
          href={perfil}
          onClick={() => setAbierto(false)}
          aria-current={pathname === perfil ? "page" : undefined}
          className={`-mx-2 block rounded-lg px-2 py-1.5 transition-colors duration-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white ${p("lg:hidden")}`}
        >
          <span className="block truncate text-sm font-semibold text-white">{usuario}</span>
          <span className="block text-xs text-white/65">{rol} · Ver perfil</span>
        </Link>
        {plegado ? (
          <Link
            href={perfil}
            aria-label={`${usuario}, ${rol}. Ver perfil`}
            aria-current={pathname === perfil ? "page" : undefined}
            title={`${usuario} · ${rol}`}
            className="mx-auto hidden size-10 items-center justify-center rounded-full bg-white/15 text-sm font-semibold text-white transition-colors duration-200 hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white lg:flex"
          >
            {inicialesDe(usuario)}
          </Link>
        ) : null}
        {cambiarEmpresa ? (
          <Link
            href="/portal"
            title={plegado ? "Cambiar de empresa" : undefined}
            className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-white/10 text-sm whitespace-nowrap text-white transition-colors duration-200 hover:bg-white/15"
          >
            <ArrowLeftRight className="size-4 shrink-0" strokeWidth={2} />
            <span className={p("lg:sr-only")}>Cambiar de empresa</span>
          </Link>
        ) : null}
        <form action={salir} className="mt-2">
          <button
            type="submit"
            title={plegado ? "Cerrar sesión" : undefined}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/20 text-sm whitespace-nowrap text-white transition-colors duration-200 hover:bg-white/10"
          >
            <LogOut className="size-4 shrink-0" strokeWidth={2} />
            <span className={p("lg:sr-only")}>Cerrar sesión</span>
          </button>
        </form>
        <p className={`mt-4 text-center text-[0.65rem] whitespace-nowrap text-white/50 ${p("lg:hidden")}`}>
          Desarrollado por ALZAK
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Móvil: barra superior con el botón de menú. */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-[var(--t-profundo)] px-4 lg:hidden print:hidden">
        <div className="flex h-11 items-center rounded-lg bg-white px-3">
          <Image src={logo.src} alt={empresa} width={logo.ancho} height={logo.alto} className="max-h-8 w-auto" />
        </div>
        <button
          type="button"
          onClick={() => setAbierto(true)}
          aria-label="Abrir menú"
          aria-expanded={abierto}
          className="inline-flex size-11 items-center justify-center rounded-lg text-white"
        >
          <Menu className="size-6" />
        </button>
      </header>

      {abierto ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setAbierto(false)}
            className="absolute inset-0 bg-black/40"
          />
          <aside className="absolute inset-y-0 left-0 w-72 bg-[var(--t-profundo)]">
            <button
              type="button"
              onClick={() => setAbierto(false)}
              aria-label="Cerrar menú"
              className="absolute top-3 right-3 z-10 inline-flex size-9 items-center justify-center rounded-lg text-white/80"
            >
              <X className="size-5" />
            </button>
            {contenido}
          </aside>
        </div>
      ) : null}

      {/*
        `data-plegado` es lo que lee `.portal-contenido` (hermano en el layout de
        servidor) para acompañar el ancho sin convertir el layout en cliente.
      */}
      <aside
        data-plegado={plegado ? "si" : "no"}
        className={`portal-barra fixed inset-y-0 left-0 z-30 hidden overflow-hidden bg-[var(--t-profundo)] transition-[width] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none lg:block ${
          plegado ? "w-[4.5rem]" : "w-64"
        }`}
      >
        {contenido}
      </aside>
    </>
  );
}
