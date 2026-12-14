/** Utilidades de fecha del panel. Las fechas llegan de MySQL como texto. */

export function aFecha(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(v.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fechaCorta(v: string | null) {
  const d = aFecha(v);
  if (!d) return v ?? "sin registros";
  return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
}

export function diasDesde(v: string | null) {
  const d = aFecha(v);
  return d ? Math.floor((Date.now() - d.getTime()) / 86_400_000) : null;
}

export function textoAntiguedad(dias: number | null) {
  if (dias === null) return "sin datos";
  if (dias === 0) return "hoy";
  if (dias === 1) return "ayer";
  return `hace ${dias} días`;
}

/** Más de un mes sin registros: se marca como pendiente de revisar. */
export const DIAS_SIN_REPORTAR = 30;

export function tonoAntiguedad(dias: number | null) {
  if (dias === null) return "bg-black/[0.06] text-ink-soft";
  if (dias <= 7) return "bg-[#e3f5ea] text-[#1e6b3e]";
  if (dias <= DIAS_SIN_REPORTAR) return "bg-[#fdf0e3] text-[#8a4a12]";
  return "bg-[#fdeceb] text-[#a0281c]";
}
