/**
 * Mini gráfica de línea para las tarjetas del Inicio.
 *
 * SVG a mano y sin librería: son seis puntos y se pinta en el servidor, así
 * que no hace falta mandar Recharts (ni nada) al navegador por una tarjeta.
 * Sin ejes ni etiquetas a propósito: solo se lee la forma (sube, baja, se
 * apagó); las cifras exactas van en el aria-label y en la ficha del centro.
 */
export type PuntoMes = { etiqueta: string; valor: number };

export function Sparkline({
  id,
  puntos,
  color,
  descripcion,
  ancho = 104,
  alto = 36,
}: {
  /** Único en la página: el degradado se referencia por id. */
  id: string;
  puntos: PuntoMes[];
  color: string;
  /** Inicio del texto para lectores de pantalla, por ejemplo "Encuestas por mes en SURA". */
  descripcion: string;
  ancho?: number;
  alto?: number;
}) {
  // Margen para que el trazo y el punto final no se corten en los bordes.
  const m = 3.5;
  const max = Math.max(0, ...puntos.map((p) => p.valor));
  const paso = puntos.length > 1 ? (ancho - m * 2) / (puntos.length - 1) : 0;
  const xy = puntos.map((p, i) => {
    const x = m + i * paso;
    // Sin datos en ningún mes: la línea queda plana abajo en lugar de dividir por cero.
    const y = max ? alto - m - (p.valor / max) * (alto - m * 2) : alto - m;
    return [x, y] as const;
  });
  const linea = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = xy.length ? `${linea} L${xy[xy.length - 1][0].toFixed(1)} ${alto} L${xy[0][0].toFixed(1)} ${alto} Z` : "";
  const ultimo = xy[xy.length - 1];
  const texto = `${descripcion}: ${puntos.map((p) => `${p.etiqueta} ${p.valor.toLocaleString("es-CO")}`).join(", ")}`;

  return (
    <svg
      width={ancho}
      height={alto}
      viewBox={`0 0 ${ancho} ${alto}`}
      role="img"
      aria-label={texto}
      className="block shrink-0 overflow-visible"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.2} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {max ? (
        <>
          <path d={area} fill={`url(#${id})`} />
          <path d={linea} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
          {/* El último mes marcado: es el que se compara con "este mes" debajo de la cifra. */}
          {ultimo ? <circle cx={ultimo[0]} cy={ultimo[1]} r={2.75} fill={color} stroke="white" strokeWidth={1.5} /> : null}
        </>
      ) : (
        // Seis meses en cero: una línea gris punteada dice "nada" sin parecer un error de dibujo.
        <path d={linea} fill="none" stroke="#c7c7cc" strokeWidth={1.5} strokeDasharray="2 3" strokeLinecap="round" />
      )}
    </svg>
  );
}
