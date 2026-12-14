"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, Download, Link2, MoreHorizontal } from "lucide-react";
import { DialogoCsv } from "./DialogoCsv";
import { leerMarca } from "./useDialogo";

/**
 * Menú "⋯" de una tarjeta, como en Radar: descargar los datos de la gráfica y
 * copiar un enlace que lleva directo a ella. Los datos son agregados, nunca
 * registros de pacientes, así que el CSV se arma aquí con lo que ya se ve.
 * "Descargar CSV" no baja de inmediato: abre una vista previa donde se eligen
 * las columnas.
 */
export function MenuTarjeta({
  ancla,
  descarga,
}: {
  ancla: string;
  descarga?: { nombre: string; columnas: string[]; filas: (string | number)[][] };
}) {
  const [abierto, setAbierto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const botonMas = useRef<HTMLButtonElement>(null);
  // Estilo de marca copiado al abrir: el diálogo se pinta fuera del layout.
  const [dialogo, setDialogo] = useState<CSSProperties | null>(null);

  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", cerrar);
    document.addEventListener("keydown", cerrar);
    return () => {
      document.removeEventListener("mousedown", cerrar);
      document.removeEventListener("keydown", cerrar);
    };
  }, [abierto]);

  const abrirDialogo = () => {
    setAbierto(false);
    setDialogo(leerMarca(botonMas.current));
  };

  const copiar = async () => {
    const url = `${location.origin}${location.pathname}${location.search}#${ancla}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
    } catch {
      // Sin permiso de portapapeles: se deja la URL en la barra para copiarla a mano.
      history.replaceState(null, "", `#${ancla}`);
    }
  };

  return (
    <span ref={caja} className="relative inline-flex items-center gap-0.5">
      <button
        type="button"
        onClick={copiar}
        aria-label="Copiar enlace a esta gráfica"
        title={copiado ? "Enlace copiado" : "Copiar enlace"}
        className="inline-flex size-7 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-surface-muted hover:text-heading"
      >
        {copiado ? <Check className="size-4 text-riesgo-bajo" strokeWidth={2.25} /> : <Link2 className="size-4" strokeWidth={2} />}
      </button>
      {descarga ? (
        <>
          <button
            ref={botonMas}
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-label="Más opciones"
            aria-expanded={abierto}
            aria-haspopup="menu"
            className="inline-flex size-7 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-surface-muted hover:text-heading"
          >
            <MoreHorizontal className="size-4" strokeWidth={2.25} />
          </button>
          {abierto ? (
            // `span` y no `div`: el menú vive dentro del `<p>` del subtítulo de la tarjeta, y un `div` ahí es HTML inválido.
            <span role="menu" className="absolute top-full left-0 z-30 mt-1 block w-48 rounded-xl border border-hairline bg-surface p-1 shadow-lg">
              <button
                type="button"
                role="menuitem"
                onClick={abrirDialogo}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-heading hover:bg-surface-muted"
              >
                <Download className="size-4 text-ink-soft" strokeWidth={2} />
                Descargar CSV
              </button>
            </span>
          ) : null}
          {dialogo ? (
            <DialogoCsv datos={descarga} cerrar={() => setDialogo(null)} disparador={botonMas} marca={dialogo} />
          ) : null}
        </>
      ) : null}
    </span>
  );
}
