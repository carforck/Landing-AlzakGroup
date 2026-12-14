/**
 * Armado de CSV compartido por la descarga de registros (servidor) y por las
 * tarjetas del tablero (cliente). Vive aparte y sin `server-only` para que las
 * dos salidas escapen igual y lo que se ve en la vista previa sea lo que llega
 * al archivo.
 */

export type Separador = ";" | ",";

export const SEPARADORES: readonly Separador[] = [";", ","];

/** Marca de orden de bytes: sin ella Excel abre el UTF-8 como Latin-1 y rompe las tildes. */
export const BOM = "﻿";

const NUMERO = /^-?\d+(?:[.,]\d+)?$/;

/**
 * Neutraliza fórmulas: un nombre que empiece por "=" se ejecutaría al abrir
 * el archivo en Excel. Los números negativos se dejan tal cual, porque un "-"
 * delante de una cifra no es una fórmula y el apóstrofo la volvería texto.
 */
export function valorSeguro(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (NUMERO.test(s)) return s;
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** Comillas sólo cuando hacen falta: si el valor trae el separador, comillas o saltos de línea. */
export function celdaCsv(v: unknown, sep: Separador): string {
  return comillas(valorSeguro(v), sep);
}

function comillas(s: string, sep: Separador) {
  return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Celda de "documento como texto" para Excel: `="43019104"`. Excel convierte
 * cualquier cifra larga en número (4,30191E+07 y sin ceros a la izquierda) y
 * no hay forma de evitarlo en un CSV salvo escribirla como fórmula de texto.
 * Sólo se hace con cifras puras: la fórmula no puede llevar nada del visitante
 * que se ejecute. El precio: otras herramientas (R, Python, bases de datos)
 * leen el `="…"` literal, por eso es una opción y no lo de siempre.
 */
export function celdaTextoExcel(v: unknown, sep: Separador): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /^\d+$/.test(s) ? comillas(`="${s}"`, sep) : celdaCsv(s, sep);
}

/**
 * CSV completo con BOM y saltos CRLF, que es lo que espera Excel en Windows.
 * `textoExcel`: índices de columna que van como `celdaTextoExcel`.
 */
export function armarCsv(
  encabezados: readonly string[],
  filas: readonly (readonly unknown[])[],
  sep: Separador,
  textoExcel: readonly number[] = [],
): string {
  const cabecera = encabezados.map((v) => celdaCsv(v, sep)).join(sep);
  const cuerpo = filas.map((f) => f.map((v, i) => (textoExcel.includes(i) ? celdaTextoExcel(v, sep) : celdaCsv(v, sep))).join(sep));
  return `${BOM}${[cabecera, ...cuerpo].join("\r\n")}`;
}
