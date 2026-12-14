"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download } from "lucide-react";

/**
 * "Total de registros por centro", como la tabla del tablero de Shiny, con
 * orden por cualquiera de las dos columnas y descarga en CSV.
 *
 * El CSV se arma en el navegador: son cinco filas de agregados (conteos y una
 * fecha), sin un solo dato de paciente, así que no hace falta otra ruta en el
 * servidor ni volver a consultar la base. Va en UTF-8 con BOM y separado por
 * punto y coma porque es lo que Excel en español abre bien con doble clic.
 */

export type FilaTotales = {
  clave: string;
  nombre: string;
  color: string;
  href: string | null;
  /** null: la base del centro no respondió. */
  registros: number | null;
  alto: number;
  moderado: number;
  bajo: number;
  /** "dd/mm/aaaa" o null. */
  ultimo: string | null;
};

type Columna = "nombre" | "registros";

const cifra = (n: number) => n.toLocaleString("es-CO");

/** Comillas solo cuando el valor las necesita (separador, comillas o salto de línea). */
const celda = (v: string | number) => {
  const s = String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function TablaTotalesCentros({ filas, hoy }: { filas: FilaTotales[]; hoy: string }) {
  // Por defecto, por nombre: es el orden del tablero de Shiny y el de la franja de arriba.
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: "nombre", asc: true });

  const ordenadas = [...filas].sort((a, b) => {
    const r =
      orden.col === "nombre"
        ? a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" })
        : (a.registros ?? -1) - (b.registros ?? -1);
    return orden.asc ? r : -r;
  });
  const total = filas.reduce((s, f) => s + (f.registros ?? 0), 0);
  const caidos = filas.filter((f) => f.registros === null).length;

  function ordenarPor(col: Columna) {
    // Primer clic en Registros: de mayor a menor, que es lo que se busca casi siempre.
    setOrden((o) => (o.col === col ? { col, asc: !o.asc } : { col, asc: col === "nombre" }));
  }

  function descargar() {
    const lineas = [
      ["Centro", "Registros", "Alto", "Moderado", "Bajo", "Último registro"],
      ...ordenadas.map((f) =>
        f.registros === null
          ? [f.nombre, "sin datos", "", "", "", ""]
          : [f.nombre, f.registros, f.alto, f.moderado, f.bajo, f.ultimo ?? ""],
      ),
      ["Total", total, "", "", "", ""],
    ];
    const texto = "﻿" + lineas.map((l) => l.map(celda).join(";")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `registros-por-centro-${hoy}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Se libera en el siguiente ciclo: algunos navegadores aún leen la URL al volver de click().
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  // Función y no componente: se llama al pintar y no crea un tipo nuevo de componente en cada render.
  const cabecera = (col: Columna, texto: string, alinear: string) => {
    const activa = orden.col === col;
    const Icono = !activa ? ChevronsUpDown : orden.asc ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        className={`px-4 ${alinear}`}
        aria-sort={activa ? (orden.asc ? "ascending" : "descending") : "none"}
      >
        <button type="button" onClick={() => ordenarPor(col)} className="tabla-orden">
          {texto}
          <Icono className={`size-3 ${activa ? "text-heading" : "text-ink-soft/60"}`} strokeWidth={2.25} aria-hidden />
        </button>
      </th>
    );
  };

  return (
    <section className="mac-grupo flex min-w-0 flex-col overflow-hidden" aria-labelledby="totales-centro">
      <div className="border-b border-[var(--mac-separador)] px-4 py-3">
        <h2 id="totales-centro" className="text-[13px] font-semibold text-heading">
          Total de registros por centro
        </h2>
        <p className="mt-0.5 text-[12px] text-ink-soft">Todas las filas, con y sin riesgo calculado.</p>
      </div>

      <table className="w-full text-[13px]">
        <caption className="sr-only">Registros por centro. Las cabeceras ordenan la tabla.</caption>
        <thead>
          <tr className="text-left">
            {cabecera("nombre", "Centro", "text-left")}
            {cabecera("registros", "Registros", "text-right")}
          </tr>
        </thead>
        <tbody>
          {ordenadas.map((f) => (
            <tr key={f.clave}>
              <th scope="row" className="px-4 py-2 text-left font-medium">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: f.color }} aria-hidden />
                  {f.href ? (
                    <Link href={f.href} className="truncate text-heading hover:text-[var(--mac-acento)] hover:underline">
                      {f.nombre}
                    </Link>
                  ) : (
                    <span className="truncate text-heading">{f.nombre}</span>
                  )}
                </span>
              </th>
              <td className="px-4 py-2 text-right tabular-nums">
                {f.registros === null ? <span className="text-[12px] text-[#a0281c]">sin datos</span> : cifra(f.registros)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-[var(--mac-separador)]">
            <th scope="row" className="px-4 py-2.5 text-left font-semibold text-heading">
              Total
            </th>
            <td className="px-4 py-2.5 text-right font-semibold text-heading tabular-nums">{cifra(total)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mac-separador)] px-4 py-3">
        <p className="text-[11.5px] text-ink-soft">
          {caidos ? `${caidos} ${caidos === 1 ? "centro" : "centros"} sin respuesta` : "CSV con riesgo y último registro"}
        </p>
        <button type="button" className="mac-btn" onClick={descargar}>
          <Download className="size-4" strokeWidth={2} aria-hidden />
          Descargar tabla
        </button>
      </div>
    </section>
  );
}
