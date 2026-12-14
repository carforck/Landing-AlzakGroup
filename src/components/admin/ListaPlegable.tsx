"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

/**
 * Lista que muestra las primeras filas y guarda el resto tras un botón.
 *
 * En el Inicio, "Requiere atención" puede crecer (un aviso por persona sin
 * empresa, por centro callado...) y empujar los centros fuera de la primera
 * pantalla. Se enseñan unas pocas para que el bloque siga siendo un vistazo y
 * el resto queda a un clic, sin salir de la página.
 *
 * Las filas llegan ya pintadas desde el servidor (son elementos, que sí se
 * pueden pasar a un componente de cliente); aquí solo se decide cuántas se ven.
 */
export function ListaPlegable({ filas, visibles = 4 }: { filas: ReactNode[]; visibles?: number }) {
  const [abierta, setAbierta] = useState(false);
  const id = useId();
  const sobran = filas.length - visibles;

  return (
    <>
      <ul id={id} className="divide-y divide-[var(--mac-separador)]">
        {abierta || sobran <= 0 ? filas : filas.slice(0, visibles)}
      </ul>
      {sobran > 0 ? (
        <div className="border-t border-[var(--mac-separador)] px-4 py-2 sm:px-5">
          <button
            type="button"
            onClick={() => setAbierta((v) => !v)}
            aria-expanded={abierta}
            aria-controls={id}
            className="inline-flex items-center gap-1 rounded-md text-[12px] font-medium text-[var(--mac-acento)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mac-acento)]"
          >
            {abierta ? "Ver menos" : `Ver todos (${filas.length})`}
            <ChevronDown className={`size-3.5 transition-transform ${abierta ? "rotate-180" : ""}`} strokeWidth={2.25} />
          </button>
        </div>
      ) : null}
    </>
  );
}
