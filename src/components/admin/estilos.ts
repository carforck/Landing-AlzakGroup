/**
 * Clases compartidas por los formularios del panel, para que todos se vean
 * igual. Las piezas (`mac-btn`, `mac-campo`, `mac-grupo`…) están en
 * globals.css, bajo la sección de administración con aspecto de macOS.
 */

export const campo = "mac-campo";

export const borde = (error?: string) => (error ? "border-riesgo-alto" : "border-[#d2d2d7]");

export const etiqueta = "text-[12px] font-medium text-ink-soft";

export const botonPrimario = "mac-btn mac-btn-primario";

export const botonSecundario = "mac-btn";

export const botonPeligro = "mac-btn mac-btn-peligro";

export const tarjeta = "mac-grupo";

export const pastilla = "rounded-full px-2 py-0.5 text-[11px] font-medium";
export const pastillaActiva = `${pastilla} bg-[#e3f5ea] text-[#1e6b3e]`;
export const pastillaInactiva = `${pastilla} bg-black/[0.06] text-ink-soft`;
