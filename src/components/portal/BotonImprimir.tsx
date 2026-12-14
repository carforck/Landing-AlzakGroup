"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";

/**
 * Botón "Imprimir" de la página de impresión de registros y, si la URL trae
 * `auto=1`, apertura automática del diálogo de impresión al cargar.
 *
 * El `auto=1` se quita de la URL justo antes de imprimir: así una recarga, o
 * volver a la pestaña desde el historial, no abre el diálogo otra vez.
 */
export function BotonImprimir({ auto }: { auto: boolean }) {
  useEffect(() => {
    if (!auto) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("auto");
    window.history.replaceState(window.history.state, "", url);
    // Se espera a que carguen fuentes e imágenes (el logo): si no, la primera
    // hoja puede salir con la cabecera vacía.
    let cancelado = false;
    const imprimir = () => {
      if (!cancelado) window.print();
    };
    if (document.readyState === "complete") void document.fonts.ready.then(imprimir);
    else window.addEventListener("load", () => void document.fonts.ready.then(imprimir), { once: true });
    return () => {
      cancelado = true;
    };
  }, [auto]);

  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--t-primario)] px-4 text-sm font-medium text-white hover:opacity-90 print:hidden"
    >
      <Printer className="size-4" strokeWidth={2} aria-hidden />
      Imprimir
    </button>
  );
}
