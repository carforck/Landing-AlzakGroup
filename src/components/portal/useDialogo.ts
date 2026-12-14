"use client";

import { useEffect, useRef, type CSSProperties, type RefObject } from "react";

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Variables de marca que pone el layout del portal. */
const VARIABLES_MARCA = ["--t-primario", "--t-profundo", "--t-acento", "--t-suave"] as const;

/**
 * Comportamiento común de los diálogos modales del portal: Esc cierra, el
 * foco queda atrapado dentro, la página de fondo no se desplaza y al cerrar
 * el foco vuelve a quien abrió el diálogo.
 *
 * Los diálogos se pintan con un portal en `body` (el menú de las tarjetas
 * vive dentro de un `<p>` y de tarjetas con bordes recortados), así que
 * pierden las variables de marca que el layout pone en su contenedor. Por eso
 * se copian del botón que abre con `leerMarca` y van en el `style` del diálogo.
 */
export function useDialogo(
  abierto: boolean,
  cerrar: () => void,
  disparador: RefObject<HTMLElement | null>,
) {
  const caja = useRef<HTMLDivElement>(null);
  // `cerrar` cambia en cada render del padre; se guarda en una ref para no
  // reinstalar los manejadores (y robar el foco) cada vez.
  const cerrarRef = useRef(cerrar);
  useEffect(() => {
    cerrarRef.current = cerrar;
  }, [cerrar]);

  useEffect(() => {
    if (!abierto) return;
    const origen = disparador.current;

    const previoOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Primer foco: el elemento marcado con `data-autofoco` o, si no hay, el primero enfocable.
    const t = window.setTimeout(() => {
      const c = caja.current;
      if (!c) return;
      const destino = c.querySelector<HTMLElement>("[data-autofoco]") ?? c.querySelector<HTMLElement>(ENFOCABLES);
      destino?.focus();
    }, 0);

    const teclado = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cerrarRef.current();
        return;
      }
      if (e.key !== "Tab" || !caja.current) return;
      const lista = [...caja.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (!lista.length) return;
      const primero = lista[0];
      const ultimo = lista[lista.length - 1];
      const activo = document.activeElement;
      if (e.shiftKey && (activo === primero || !caja.current.contains(activo))) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (activo === ultimo || !caja.current.contains(activo))) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", teclado);

    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", teclado);
      document.body.style.overflow = previoOverflow;
      // Devolver el foco a quien abrió, si sigue en la página.
      if (origen && document.contains(origen)) origen.focus();
    };
  }, [abierto, disparador]);

  return caja;
}

/** Variables de marca vistas desde `el`, para llevarlas al diálogo pintado fuera del layout. */
export function leerMarca(el: HTMLElement | null): CSSProperties {
  if (!el) return {};
  const cs = getComputedStyle(el);
  const vars: Record<string, string> = {};
  for (const v of VARIABLES_MARCA) {
    const valor = cs.getPropertyValue(v).trim();
    if (valor) vars[v] = valor;
  }
  return vars as CSSProperties;
}
