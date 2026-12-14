/**
 * Color categórico de cada centro en el reporte de seguimiento.
 *
 * No se usan los colores de marca: SURA, FOSCAL y Sanitas son tres azules casi
 * iguales y en una gráfica de líneas no se distinguirían. Esta paleta sale de
 * la de referencia del método de visualización (azul, naranja, aguamarina,
 * violeta, magenta) y se validó con su script: separación suficiente para
 * daltonismo entre series vecinas y ninguna pareja confundible con visión
 * normal. El aguamarina queda por debajo de 3:1 sobre blanco, por eso la
 * identidad nunca va solo en el color: hay leyenda con nombre, tooltip con
 * nombre y la tabla al lado.
 *
 * El color sigue a la entidad, no al orden: va fijado por slug para que
 * ocultar un centro o que cambie el ranking no repinte a los demás. Un centro
 * nuevo toma el primer color libre de la reserva en el orden de la lista.
 */
const FIJOS: Record<string, string> = {
  sura: "#2a78d6",
  foscal: "#eb6834",
  sanitas: "#1baf7a",
  medisinu: "#6250d6",
  biotorax: "#d55181",
};

/** Reserva para centros sin color fijo: verde, ocre y rojo de la misma familia; después, gris. */
const RESERVA = ["#008300", "#c98500", "#e34948"];
const GRIS = "#8e8e93";

/** Clave estable de un centro: su slug o, con la lista de respaldo, el nombre en minúsculas sin tildes. */
export function claveCentro(slug: string | null, nombre: string) {
  return (slug ?? nombre)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Asigna un color a cada clave, respetando los fijos y repartiendo la reserva en orden. */
export function coloresCentros(claves: string[]): Map<string, string> {
  const mapa = new Map<string, string>();
  let libre = 0;
  for (const c of claves) {
    mapa.set(c, FIJOS[c] ?? RESERVA[libre++] ?? GRIS);
  }
  return mapa;
}
