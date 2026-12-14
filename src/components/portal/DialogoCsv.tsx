"use client";

import { useId, useMemo, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import { armarCsv } from "../../lib/csv";
import { useDialogo } from "./useDialogo";

export type DatosCsv = { nombre: string; columnas: string[]; filas: (string | number)[][] };

/**
 * Vista previa de la descarga de una tarjeta del tablero. Los datos son
 * agregados y pocos (ya están en pantalla), así que se muestran todos y el
 * CSV se arma aquí mismo, con las columnas que se dejen marcadas.
 *
 * Se monta sólo mientras está abierto: cada apertura empieza con todas las
 * columnas marcadas.
 */
export function DialogoCsv({
  datos,
  cerrar,
  disparador,
  marca,
}: {
  datos: DatosCsv;
  cerrar: () => void;
  disparador: RefObject<HTMLElement | null>;
  marca: CSSProperties;
}) {
  const caja = useDialogo(true, cerrar, disparador);
  const idTitulo = useId();
  const [marcadas, setMarcadas] = useState<boolean[]>(() => datos.columnas.map(() => true));
  const indices = useMemo(() => marcadas.flatMap((m, i) => (m ? [i] : [])), [marcadas]);

  const descargar = () => {
    if (!indices.length) return;
    const csv = armarCsv(
      indices.map((i) => datos.columnas[i]),
      datos.filas.map((f) => indices.map((i) => f[i])),
      ";",
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `${datos.nombre}.csv` }).click();
    URL.revokeObjectURL(url);
    cerrar();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
      style={marca}
      onMouseDown={(e) => {
        // Clic en el fondo, fuera de la caja: cerrar, como Esc.
        if (e.target === e.currentTarget) cerrar();
      }}
    >
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="flex max-h-[92dvh] w-full min-w-0 flex-col rounded-t-2xl border border-hairline bg-surface shadow-xl sm:max-w-xl sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <h2 id={idTitulo} className="text-base font-bold text-heading">
              Descargar CSV
            </h2>
            <p className="mt-0.5 truncate text-xs text-body" title={`${datos.nombre}.csv`}>
              {datos.nombre}.csv
            </p>
          </div>
          <button
            type="button"
            onClick={cerrar}
            aria-label="Cerrar"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-body hover:bg-surface-muted hover:text-heading"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <fieldset>
            <legend className="text-sm font-semibold text-heading">Columnas</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {datos.columnas.map((c, i) => (
                <label
                  key={c}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-hairline px-3 py-1.5 text-sm text-heading has-[:checked]:border-[var(--t-primario)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--t-primario)]"
                >
                  <input
                    type="checkbox"
                    checked={marcadas[i]}
                    onChange={(e) => setMarcadas((m) => m.map((v, j) => (j === i ? e.target.checked : v)))}
                    className="size-4 accent-[var(--t-primario)]"
                  />
                  {c}
                </label>
              ))}
            </div>
          </fieldset>

          <h3 className="mt-5 text-sm font-semibold text-heading">
            Vista previa{" "}
            <span className="font-normal text-body">
              ({datos.filas.length.toLocaleString("es-CO")} {datos.filas.length === 1 ? "fila" : "filas"})
            </span>
          </h3>
          {indices.length ? (
            <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-hairline" tabIndex={0} aria-label="Vista previa del archivo">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    {indices.map((i) => (
                      <th
                        key={i}
                        scope="col"
                        className="sticky top-0 bg-surface-muted px-3 py-2 text-xs font-medium whitespace-nowrap text-body"
                      >
                        {datos.columnas[i]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {datos.filas.map((f, r) => (
                    <tr key={r}>
                      {indices.map((i) => (
                        <td key={i} className="px-3 py-1.5 whitespace-nowrap text-heading tabular-nums">
                          {String(f[i] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 rounded-xl border border-dashed border-hairline px-4 py-6 text-center text-sm text-body">
              Marca al menos una columna.
            </p>
          )}
          <p className="mt-3 text-xs text-body">CSV separado por punto y coma, en UTF-8: se abre en Excel con tildes y en columnas.</p>
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-hairline px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={cerrar}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-hairline px-4 text-sm font-medium text-heading hover:bg-surface-muted"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={descargar}
            disabled={!indices.length}
            data-autofoco
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--t-primario)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="size-4" strokeWidth={2} />
            Descargar
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
