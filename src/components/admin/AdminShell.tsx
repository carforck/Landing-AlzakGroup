"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Menu, PanelLeft, Search } from "lucide-react";
import { brand, site } from "../../content/site";
import { GRUPOS, seccionDe, subpaginaDe } from "./navegacion";
import { PaletaComandos } from "./PaletaComandos";

/**
 * Armazón del panel con el comportamiento de una aplicación de macOS.
 *
 * - Barra lateral translúcida tipo Finder, plegable; recuerda cómo se dejó.
 * - Barra de herramientas con atrás/adelante y la ruta de la pantalla.
 * - ⌘K (Ctrl+K fuera de Mac) o «/» abren la búsqueda rápida.
 * - En pantallas táctiles, deslizar desde el borde izquierdo abre el menú y
 *   deslizar hacia la izquierda lo cierra.
 */

// ── Preferencia de barra plegada, en localStorage (sólo comodidad) ────────
const CLAVE_PLEGADO = "admin-barra-plegada";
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
  return () => oyentes.delete(f);
}

const nada = () => () => {};
const esMacCliente = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const plegado = useSyncExternalStore(suscribir, leerPlegado, () => false);
  const esMac = useSyncExternalStore(nada, esMacCliente, () => true);
  const [abierto, setAbierto] = useState(false);
  const [paleta, setPaleta] = useState(false);
  const cerrarPaleta = useCallback(() => setPaleta(false), []);

  // Atajos de teclado.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      const escribiendo = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaleta((v) => !v);
      } else if (e.key === "/" && !escribiendo) {
        e.preventDefault();
        setPaleta(true);
      } else if (e.key === "Escape") {
        setAbierto(false);
      }
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, []);

  // Gesto de deslizar en táctil.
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
      const dy = Math.abs(t.clientY - i.y);
      if (dy > 60) return;
      if (i.borde && dx > 60) setAbierto(true);
      else if (dx < -60) setAbierto(false);
    };
    window.addEventListener("touchstart", inicio, { passive: true });
    window.addEventListener("touchend", fin, { passive: true });
    return () => {
      window.removeEventListener("touchstart", inicio);
      window.removeEventListener("touchend", fin);
    };
  }, []);

  const actual = seccionDe(pathname);
  const sub = subpaginaDe(pathname);
  const atajo = esMac ? "⌘K" : "Ctrl K";

  return (
    <div className="admin-mac min-h-[100svh]">
      {abierto ? (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setAbierto(false)}
          className="mac-velo fixed inset-0 z-40 bg-black/25 lg:hidden"
        />
      ) : null}

      <aside
        data-plegado={plegado ? "si" : "no"}
        className={`admin-sidebar mac-barra fixed inset-y-0 left-0 z-50 flex flex-col transition-[transform,width] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] lg:translate-x-0 ${
          plegado ? "lg:w-[4.25rem]" : "lg:w-60"
        } w-64 ${abierto ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}
      >
        <div className={`flex h-14 shrink-0 items-center ${plegado ? "lg:justify-center" : ""} px-4`}>
          <Link href="/admin" aria-label={`${site.name} · Administración`} className={plegado ? "lg:hidden" : ""}>
            <Image
              src={brand.logo.color}
              alt={site.name}
              width={brand.logo.aspect.width}
              height={brand.logo.aspect.height}
              className="h-6 w-auto"
              priority
            />
          </Link>
          {plegado ? (
            <span aria-hidden className="hidden size-8 items-center justify-center rounded-lg bg-[var(--mac-acento)] text-sm font-bold text-white lg:inline-flex">
              A
            </span>
          ) : null}
        </div>

        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => setPaleta(true)}
            title={`Buscar (${atajo})`}
            className={`mac-item w-full text-ink-soft ${plegado ? "lg:justify-center lg:px-0" : ""}`}
            style={{ background: "rgba(0,0,0,0.05)" }}
          >
            <Search className="size-4 shrink-0" strokeWidth={2} />
            <span className={`flex-1 text-left ${plegado ? "lg:hidden" : ""}`}>Buscar</span>
            <kbd className={`mac-tecla ${plegado ? "lg:hidden" : ""}`}>{atajo}</kbd>
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pt-3" aria-label="Secciones de administración">
          {GRUPOS.map((g) => (
            <div key={g.titulo}>
              <p className={`px-2.5 pb-1 text-[11px] font-semibold text-ink-soft/80 ${plegado ? "lg:sr-only" : ""}`}>{g.titulo}</p>
              <ul className="space-y-px">
                {g.secciones.map((s) => {
                  const Icono = s.icono;
                  if (!s.href) {
                    return (
                      <li key={s.titulo}>
                        <span
                          title={`${s.titulo} · en construcción`}
                          className={`mac-item cursor-default opacity-45 hover:bg-transparent ${plegado ? "lg:justify-center lg:px-0" : ""}`}
                        >
                          <Icono className="size-4 shrink-0" strokeWidth={2} />
                          <span className={plegado ? "lg:sr-only" : ""}>{s.titulo}</span>
                        </span>
                      </li>
                    );
                  }
                  const activo = actual?.seccion.href === s.href;
                  return (
                    <li key={s.titulo}>
                      <Link
                        href={s.href}
                        onClick={() => setAbierto(false)}
                        aria-current={activo ? "page" : undefined}
                        title={s.titulo}
                        className={`mac-item ${plegado ? "lg:justify-center lg:px-0" : ""}`}
                      >
                        <Icono className="size-4 shrink-0" strokeWidth={2} />
                        <span className={plegado ? "lg:sr-only" : ""}>{s.titulo}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-[var(--mac-separador)] p-3">
          <Link href="/" title="Volver al sitio" className={`mac-item text-ink-soft ${plegado ? "lg:justify-center lg:px-0" : ""}`}>
            <ExternalLink className="size-4 shrink-0" strokeWidth={2} />
            <span className={plegado ? "lg:sr-only" : ""}>Volver al sitio</span>
          </Link>
        </div>
      </aside>

      <div className="admin-contenido">
        <header className="mac-toolbar sticky top-0 z-30 flex h-14 items-center gap-1 px-3 sm:px-4">
          <button type="button" onClick={() => setAbierto(true)} aria-label="Abrir menú" aria-expanded={abierto} className="mac-icono lg:hidden">
            <Menu className="size-[18px]" strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => guardarPlegado(!plegado)}
            aria-label={plegado ? "Mostrar barra lateral" : "Ocultar barra lateral"}
            aria-expanded={!plegado}
            title={plegado ? "Mostrar barra lateral" : "Ocultar barra lateral"}
            className="mac-icono hidden lg:inline-flex"
          >
            <PanelLeft className="size-[18px]" strokeWidth={2} />
          </button>
          <div className="ml-1 flex items-center">
            <button type="button" onClick={() => router.back()} aria-label="Atrás" title="Atrás" className="mac-icono">
              <ChevronLeft className="size-[18px]" strokeWidth={2.25} />
            </button>
            <button type="button" onClick={() => router.forward()} aria-label="Adelante" title="Adelante" className="mac-icono">
              <ChevronRight className="size-[18px]" strokeWidth={2.25} />
            </button>
          </div>

          <nav aria-label="Ruta" className="ml-2 flex min-w-0 items-center gap-1.5 text-[13px]">
            {actual ? (
              <>
                <span className="hidden text-ink-soft sm:inline">{actual.grupo.titulo}</span>
                <ChevronRight className="hidden size-3.5 shrink-0 text-ink-soft/60 sm:inline" />
                {sub ? (
                  <>
                    <Link href={actual.seccion.href!} className="truncate text-ink-soft hover:text-heading">
                      {actual.seccion.titulo}
                    </Link>
                    <ChevronRight className="size-3.5 shrink-0 text-ink-soft/60" />
                    <span className="truncate font-semibold text-heading">{sub}</span>
                  </>
                ) : (
                  <span className="truncate font-semibold text-heading">{actual.seccion.titulo}</span>
                )}
              </>
            ) : (
              <span className="font-semibold text-heading">Administración</span>
            )}
          </nav>

          <button
            type="button"
            onClick={() => setPaleta(true)}
            className="mac-btn ml-auto hidden w-56 justify-start text-ink-soft sm:inline-flex"
          >
            <Search className="size-3.5" strokeWidth={2.25} />
            <span className="flex-1 text-left font-normal">Buscar</span>
            <kbd className="mac-tecla">{atajo}</kbd>
          </button>
          <button type="button" onClick={() => setPaleta(true)} aria-label="Buscar" className="mac-icono ml-auto sm:hidden">
            <Search className="size-[18px]" strokeWidth={2} />
          </button>
        </header>

        {/* div y no main: el layout raíz ya pone el <main> de la página. */}
        <div key={pathname} className="mac-aparecer">
          {children}
        </div>
      </div>

      {paleta ? <PaletaComandos onCerrar={cerrarPaleta} /> : null}
    </div>
  );
}
