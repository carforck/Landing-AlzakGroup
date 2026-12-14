"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Centro, PuntoSerie } from "../../lib/capulmon-db";

/**
 * Evolución de registros: una línea de totales y, debajo, un panel por centro.
 *
 * Se descartó pintar los cinco centros como cinco líneas en el mismo eje. Dos
 * razones, y las dos son de fondo:
 *
 *  1. Cinco series necesitan cinco tonos distinguibles entre sí. La paleta de
 *     ALZAK es menta y gris; inventar cinco colores traería al proyecto una
 *     familia cromática que no es la de la marca.
 *  2. SURA aporta el 85 % de los registros. En un eje compartido, las líneas de
 *     los otros cuatro centros quedan pegadas al cero y no se lee ninguna.
 *
 * Los paneles pequeños resuelven ambas: cada centro tiene su propia escala, se
 * compara la FORMA de la actividad y no su volumen, y todo se pinta con un solo
 * tono. El volumen ya se compara en la tabla por centro.
 *
 * Es componente de cliente por el recorrido con el cursor: la caja de datos
 * sigue al mes más cercano en lugar de obligar a apuntar cada punto. El mes
 * activo se comparte entre la gráfica grande y los paneles, así que al recorrer
 * una se ve el mismo mes marcado en todas.
 *
 * Se dibuja en píxeles reales (se mide el ancho del contenedor) en vez de
 * estirar un viewBox fijo: así el trazo, los puntos y el texto de los ejes
 * conservan su grosor y tamaño en cualquier pantalla, y en móvil se eligen
 * menos etiquetas en lugar de encogerlas hasta que no se lean.
 */

/* Tonos de la marca (menta). Se repiten aquí porque el SVG los necesita como
 * atributos y así no dependen de que la variable CSS exista en el contexto. */
const TRAZO = "#2f8ba3"; // menta-600
const ACENTO = "#2a7085"; // menta-700, el mismo de --mac-acento
const RELLENO = "#5dc3da"; // menta-400, el oficial
const GRIS = "#6e6e73"; // secundario de macOS, 5:1 sobre blanco (AA)

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

function etiquetaMes(mes: string) {
  const [a, m] = mes.split("-");
  return `${MESES[Number(m) - 1] ?? m} ${a.slice(2)}`;
}

function mesLargo(mes: string) {
  const [a, m] = mes.split("-");
  return `${MESES_LARGOS[Number(m) - 1] ?? m} ${a}`;
}

const cifra = (n: number) => n.toLocaleString("es-CO");

type Punto = { x: number; y: number };

/**
 * Curva monótona (Fritsch y Carlson, la misma idea que `curveMonotoneX` de d3).
 * Suaviza sin inventar datos: entre dos meses la curva nunca sube por encima
 * del mayor ni baja por debajo del menor. Una catmull-rom normal sí lo hace y
 * dibujaría picos o valores negativos que no existen.
 */
function curva(pts: Punto[]) {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x} ${pts[0].y}`;

  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    m.push(dx === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx);
  }

  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    /* Si la pendiente cambia de signo el punto es un pico o un valle: tangente plana. */
    t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      t[i] = tau * a * m[i];
      t[i + 1] = tau * b * m[i];
    }
  }

  const f = (v: number) => v.toFixed(1);
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const dx = (p1.x - p0.x) / 3;
    d += ` C${f(p0.x + dx)} ${f(p0.y + t[i] * dx)} ${f(p1.x - dx)} ${f(p1.y - t[i + 1] * dx)} ${f(p1.x)} ${f(p1.y)}`;
  }
  return d;
}

/** Escala "redonda" para el eje: 0, 200, 400… en lugar de 0, 174, 348… */
function escala(max: number, marcas = 4) {
  if (max <= 0) return { tope: 1, pasos: [0, 1] };
  const bruto = max / marcas;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const norm = bruto / mag;
  const paso = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const tope = Math.ceil(max / paso) * paso;
  const pasos: number[] = [];
  for (let v = 0; v <= tope + paso / 2; v += paso) pasos.push(Math.round(v * 100) / 100);
  return { tope, pasos };
}

/** Variación porcentual; sin base (mes anterior en cero) no hay porcentaje honesto. */
function variacion(actual: number, anterior: number) {
  if (anterior === 0) return actual === 0 ? { pct: 0, texto: "0 %" } : null;
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  return { pct, texto: `${pct > 0 ? "+" : ""}${pct} %` };
}

/** Mide el ancho del contenedor; null hasta la primera medida (en el servidor no hay). */
function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, ancho] as const;
}

/** Índice del mes más cercano al puntero, para no obligar a apuntar cada punto. */
function indiceCercano(e: PointerEvent<Element>, izq: number, paso: number, n: number) {
  const caja = e.currentTarget.getBoundingClientRect();
  const x = e.clientX - caja.left - izq;
  if (paso <= 0) return 0;
  return Math.max(0, Math.min(n - 1, Math.round(x / paso)));
}

function Variacion({ actual, anterior }: { actual: number; anterior: number }) {
  const v = variacion(actual, anterior);
  if (!v) {
    return <span className="grafica-chip">sin base</span>;
  }
  const tono = v.pct > 0 ? "grafica-chip-sube" : v.pct < 0 ? "grafica-chip-baja" : "";
  return (
    <span className={`grafica-chip ${tono}`}>
      <span aria-hidden>{v.pct > 0 ? "↑" : v.pct < 0 ? "↓" : "→"}</span>
      {v.texto.replace("-", "−")}
    </span>
  );
}

export function SerieChart({
  serie,
  centros,
}: {
  serie: PuntoSerie[];
  centros: Centro[];
}) {
  const [activo, setActivo] = useState<number | null>(null);

  if (serie.length === 0) {
    return (
      <p className="mac-grupo p-5 text-[13px] text-ink-soft">
        No hay registros con fecha legible para construir la serie.
      </p>
    );
  }

  const n = serie.length;
  const ultimo = serie[n - 1];
  const penultimo = n > 1 ? serie[n - 2] : null;

  /*
   * El último mes suele ser el que va corriendo: su cifra es parcial y caerá
   * frente al anterior aunque la actividad sea normal. Se avisa en vez de
   * esconder la comparación.
   */
  const hoy = new Date();
  const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
  const enCurso = ultimo.mes === mesActual;

  return (
    <div className="space-y-5">
      <GraficaTotal serie={serie} activo={activo} setActivo={setActivo} enCurso={enCurso} />

      <section aria-labelledby="actividad-centro">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
          <h2 id="actividad-centro" className="text-[13px] font-semibold text-heading">
            Actividad por centro
          </h2>
          {penultimo ? (
            <p className="text-[11px] text-ink-soft" suppressHydrationWarning>
              Variación de {etiquetaMes(ultimo.mes)} frente a {etiquetaMes(penultimo.mes)}
              {enCurso ? " (mes en curso, cifra parcial)" : ""}
            </p>
          ) : null}
        </div>
        <p className="mt-1 max-w-3xl px-1 text-[12px] leading-relaxed text-ink-soft">
          Cada panel usa su propia escala, así que muestran cuándo estuvo activo cada centro, no
          cuánto aporta. El volumen se compara en la tabla.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {centros.map((c) => (
            <PanelCentro key={c} centro={c} serie={serie} activo={activo} setActivo={setActivo} />
          ))}
        </div>
      </section>
    </div>
  );
}

/* ── Gráfica grande de totales ─────────────────────────────────────────── */

const ALTO = 220;
const MARGEN = { arriba: 14, abajo: 26, izq: 8, der: 40 };

function GraficaTotal({
  serie,
  activo,
  setActivo,
  enCurso,
}: {
  serie: PuntoSerie[];
  activo: number | null;
  setActivo: (i: number | null) => void;
  enCurso: boolean;
}) {
  const [caja, ancho] = useAncho<HTMLDivElement>();
  const gid = useId().replace(/:/g, "");

  const n = serie.length;
  const totales = serie.map((p) => p.total);
  const maxTotal = Math.max(...totales);
  const picoIdx = totales.indexOf(maxTotal);
  const suma = totales.reduce((a, b) => a + b, 0);
  const promedio = Math.round(suma / n);
  const { tope, pasos } = escala(maxTotal);

  const W = ancho ?? 0;
  const plotW = Math.max(0, W - MARGEN.izq - MARGEN.der);
  const plotH = ALTO - MARGEN.arriba - MARGEN.abajo;
  const paso = n > 1 ? plotW / (n - 1) : 0;
  const xDe = (i: number) => MARGEN.izq + (n > 1 ? i * paso : plotW / 2);
  const yDe = (v: number) => MARGEN.arriba + plotH - (v / tope) * plotH;

  const pts = totales.map((v, i) => ({ x: xDe(i), y: yDe(v) }));
  const linea = curva(pts);
  const base = MARGEN.arriba + plotH;
  const area = n > 0 ? `${linea} L${pts[n - 1].x.toFixed(1)} ${base} L${pts[0].x.toFixed(1)} ${base} Z` : "";

  /* Una etiqueta de mes cada ~54 px: en móvil se saltan meses en vez de encimarse. */
  const cada = paso > 0 ? Math.max(1, Math.ceil(54 / paso)) : 1;
  /* Centradas bajo su mes, pero sin salirse del lienzo por los bordes. */
  const xEtiqueta = (i: number) => Math.max(20, Math.min(W - MARGEN.der + 18, xDe(i)));
  const etiquetaVisible = (i: number) => (n - 1 - i) % cada === 0;

  const punto = activo === null ? null : serie[activo];
  const pa = activo === null ? null : pts[activo];

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const d = e.key === "ArrowRight" ? 1 : -1;
      const desde = activo ?? (d > 0 ? -1 : n);
      setActivo(Math.max(0, Math.min(n - 1, desde + d)));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActivo(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActivo(n - 1);
    } else if (e.key === "Escape") {
      setActivo(null);
    }
  }

  return (
    <section className="mac-grupo p-4 sm:p-5" data-tarjeta="total">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h2 className="text-[13px] font-semibold text-heading">Registros por mes</h2>
          <p className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-[28px] leading-none font-semibold tracking-[-0.02em] text-heading tabular-nums">
              {cifra(suma)}
            </span>
            <span className="text-[13px] text-ink-soft">registros</span>
          </p>
          <p className="mt-1.5 text-[11px] text-ink-soft">
            {etiquetaMes(serie[0].mes)} a {etiquetaMes(serie[n - 1].mes)}, {n}{" "}
            {n === 1 ? "mes" : "meses"}
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-x-6 text-left sm:gap-x-8">
          <div>
            <dt className="text-[11px] text-ink-soft">Pico</dt>
            <dd className="mt-0.5 text-[15px] font-semibold text-heading tabular-nums">
              {cifra(maxTotal)}
            </dd>
            <dd className="text-[11px] text-ink-soft">{etiquetaMes(serie[picoIdx].mes)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-soft">Promedio</dt>
            <dd className="mt-0.5 text-[15px] font-semibold text-heading tabular-nums">
              {cifra(promedio)}
            </dd>
            <dd className="text-[11px] text-ink-soft">por mes</dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-soft" suppressHydrationWarning>
              {enCurso ? "Mes en curso" : "Último mes"}
            </dt>
            <dd className="mt-0.5 text-[15px] font-semibold text-heading tabular-nums">
              {cifra(serie[n - 1].total)}
            </dd>
            <dd className="text-[11px] text-ink-soft">{etiquetaMes(serie[n - 1].mes)}</dd>
          </div>
        </dl>
      </div>

      <div
        ref={caja}
        className="grafica-lienzo relative mt-5 outline-none"
        style={{ height: ALTO }}
        tabIndex={0}
        role="group"
        aria-label="Registros por mes. Use las flechas izquierda y derecha para recorrer los meses."
        onKeyDown={teclas}
        onBlur={() => setActivo(null)}
      >
        {ancho === null || ancho === 0 ? null : (
          <svg
            width={W}
            height={ALTO}
            className="block select-none"
            style={{ touchAction: "pan-y" }}
            role="img"
            aria-label={`Registros por mes, de ${mesLargo(serie[0].mes)} a ${mesLargo(serie[n - 1].mes)}. Total ${cifra(suma)}, promedio de ${cifra(promedio)} al mes y máximo de ${cifra(maxTotal)} en ${mesLargo(serie[picoIdx].mes)}.`}
            onPointerMove={(e) => setActivo(indiceCercano(e, MARGEN.izq, paso, n))}
            onPointerDown={(e) => setActivo(indiceCercano(e, MARGEN.izq, paso, n))}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setActivo(null);
            }}
          >
            <defs>
              <linearGradient id={`${gid}-area`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={RELLENO} stopOpacity="0.34" />
                <stop offset="60%" stopColor={RELLENO} stopOpacity="0.1" />
                <stop offset="100%" stopColor={RELLENO} stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Cuadrícula: punteada y tenue, la base sólida para anclar el cero. */}
            {pasos.map((v) => {
              const y = Math.round(yDe(v)) + 0.5;
              return (
                <g key={v}>
                  <line
                    x1={MARGEN.izq}
                    x2={W - MARGEN.der + 6}
                    y1={y}
                    y2={y}
                    stroke={v === 0 ? "rgba(0,0,0,0.14)" : "rgba(0,0,0,0.08)"}
                    strokeWidth="1"
                    strokeDasharray={v === 0 ? undefined : "2 4"}
                    shapeRendering="crispEdges"
                  />
                  <text
                    x={W}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fontSize="11"
                    fill={GRIS}
                    className="tabular-nums"
                  >
                    {cifra(v)}
                  </text>
                </g>
              );
            })}

            <path d={area} fill={`url(#${gid}-area)`} className="admin-area" />
            <path
              d={linea}
              fill="none"
              stroke={TRAZO}
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              className="admin-linea"
              style={{ ["--largo" as string]: "1" }}
            />

            {/* Guía vertical del mes activo. */}
            {pa ? (
              <line
                x1={pa.x}
                x2={pa.x}
                y1={MARGEN.arriba - 6}
                y2={base}
                stroke={ACENTO}
                strokeOpacity="0.4"
                strokeWidth="1"
                className="grafica-guia"
              />
            ) : null}

            {/* El pico queda marcado siempre: es el dato que más se pregunta. */}
            {activo !== picoIdx ? (
              <circle
                cx={pts[picoIdx].x}
                cy={pts[picoIdx].y}
                r={3.5}
                fill={ACENTO}
                stroke="#fff"
                strokeWidth="1.5"
                className="admin-punto"
              />
            ) : null}

            {pa ? (
              <g className="grafica-activo">
                <circle cx={pa.x} cy={pa.y} r={11} fill={RELLENO} fillOpacity="0.22" />
                <circle
                  cx={pa.x}
                  cy={pa.y}
                  r={5}
                  fill={ACENTO}
                  stroke="#fff"
                  strokeWidth="2"
                  className="admin-punto"
                />
              </g>
            ) : null}

            {serie.map((p, i) =>
              etiquetaVisible(i) || i === activo ? (
                <text
                  key={p.mes}
                  x={xEtiqueta(i)}
                  y={ALTO - 6}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={i === activo ? 600 : 400}
                  fill={i === activo ? "#1d1d1f" : GRIS}
                  className="tabular-nums"
                  /* La etiqueta del mes activo tapa a las vecinas: se le pone fondo con el trazo. */
                  stroke={i === activo ? "#fff" : undefined}
                  strokeWidth={i === activo ? 4 : undefined}
                  paintOrder="stroke"
                >
                  {etiquetaMes(p.mes)}
                </text>
              ) : null,
            )}
          </svg>
        )}

        {punto && pa ? (
          <div
            className="grafica-tooltip"
            aria-live="polite"
            style={{
              left: Math.max(78, Math.min(W - 78, pa.x)),
              top: pa.y < 86 ? pa.y + 18 : pa.y - 18,
              transform: `translate(-50%, ${pa.y < 86 ? "0" : "-100%"})`,
            }}
          >
            <p className="text-[11px] text-ink-soft first-letter:uppercase">{mesLargo(punto.mes)}</p>
            <p className="mt-0.5 text-[15px] font-semibold text-heading tabular-nums">
              {cifra(punto.total)}{" "}
              <span className="text-[12px] font-normal text-ink-soft">registros</span>
            </p>
            {activo !== null && activo > 0 ? (
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-soft">
                <Variacion actual={punto.total} anterior={serie[activo - 1].total} />
                <span>vs. {etiquetaMes(serie[activo - 1].mes)}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ── Panel pequeño por centro ──────────────────────────────────────────── */

const ALTO_MINI = 64;

function PanelCentro({
  centro,
  serie,
  activo,
  setActivo,
}: {
  centro: Centro;
  serie: PuntoSerie[];
  activo: number | null;
  setActivo: (i: number | null) => void;
}) {
  const [caja, ancho] = useAncho<HTMLDivElement>();
  const gid = useId().replace(/:/g, "");

  const vals = serie.map((p) => p.porCentro[centro] ?? 0);
  const n = vals.length;
  const max = Math.max(...vals, 0);
  const picoIdx = vals.indexOf(max);
  const total = vals.reduce((a, b) => a + b, 0);

  const W = ancho ?? 0;
  const pad = 4;
  const plotH = ALTO_MINI - pad * 2;
  const paso = n > 1 ? (W - pad * 2) / (n - 1) : 0;
  const xDe = (i: number) => pad + (n > 1 ? i * paso : (W - pad * 2) / 2);
  const yDe = (v: number) => pad + plotH - (max > 0 ? (v / max) * plotH : 0);
  const pts = vals.map((v, i) => ({ x: xDe(i), y: yDe(v) }));
  const linea = curva(pts);
  const base = pad + plotH;
  const area = n > 0 ? `${linea} L${pts[n - 1].x.toFixed(1)} ${base} L${pts[0].x.toFixed(1)} ${base} Z` : "";

  const pa = activo === null ? null : pts[activo];

  return (
    <article className="mac-grupo grafica-panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[13px] font-semibold text-heading">{centro}</h3>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[22px] leading-none font-semibold tracking-[-0.02em] text-heading tabular-nums">
              {cifra(activo === null ? total : vals[activo])}
            </span>
            <span className="text-[11px] text-ink-soft">
              {activo === null ? "en total" : `en ${etiquetaMes(serie[activo].mes)}`}
            </span>
          </p>
        </div>
        {n > 1 ? <Variacion actual={vals[n - 1]} anterior={vals[n - 2]} /> : null}
      </div>

      <div ref={caja} className="mt-3" style={{ height: ALTO_MINI }}>
        {ancho === null || ancho === 0 ? null : (
          <svg
            width={W}
            height={ALTO_MINI}
            className="block overflow-visible"
            style={{ touchAction: "pan-y" }}
            role="img"
            aria-label={`${centro}: ${cifra(total)} registros en el periodo, máximo mensual de ${cifra(max)} en ${mesLargo(serie[picoIdx].mes)}.`}
            onPointerMove={(e) => setActivo(indiceCercano(e, pad, paso, n))}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setActivo(null);
            }}
          >
            <defs>
              <linearGradient id={`${gid}-mini`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={RELLENO} stopOpacity="0.3" />
                <stop offset="100%" stopColor={RELLENO} stopOpacity="0" />
              </linearGradient>
            </defs>
            <line
              x1={pad}
              x2={W - pad}
              y1={base + 0.5}
              y2={base + 0.5}
              stroke="rgba(0,0,0,0.1)"
              strokeWidth="1"
              shapeRendering="crispEdges"
            />
            <path d={area} fill={`url(#${gid}-mini)`} className="admin-area" />
            <path
              d={linea}
              fill="none"
              stroke={TRAZO}
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              className="admin-linea"
              style={{ ["--largo" as string]: "1" }}
            />
            {pa ? (
              <>
                <line
                  x1={pa.x}
                  x2={pa.x}
                  y1={pad - 2}
                  y2={base}
                  stroke={ACENTO}
                  strokeOpacity="0.35"
                  strokeWidth="1"
                />
                <circle cx={pa.x} cy={pa.y} r={8} fill={RELLENO} fillOpacity="0.22" />
                <circle cx={pa.x} cy={pa.y} r={3.5} fill={ACENTO} stroke="#fff" strokeWidth="1.5" />
              </>
            ) : (
              <circle
                cx={pts[picoIdx].x}
                cy={pts[picoIdx].y}
                r={2.75}
                fill={ACENTO}
                stroke="#fff"
                strokeWidth="1.25"
              />
            )}
          </svg>
        )}
      </div>

      <div className="mt-2 flex justify-between text-[11px] text-ink-soft tabular-nums">
        <span>{etiquetaMes(serie[0].mes)}</span>
        <span>pico {cifra(max)}</span>
        <span>{etiquetaMes(serie[n - 1].mes)}</span>
      </div>
    </article>
  );
}
