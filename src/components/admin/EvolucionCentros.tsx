"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/**
 * Evolución de registros por centro: una línea por centro en un eje común,
 * como la gráfica del tablero de Shiny que el equipo ya lee.
 *
 * `SerieChart` (en /admin/evolucion) eligió paneles pequeños porque SURA aporta
 * cerca del 80 % de los registros y aplasta a los demás contra el cero. Aquí
 * se pide la vista del tablero, así que se resuelve de otra forma: la leyenda
 * oculta o muestra centros y el eje Y se reescala a lo visible. Ocultar SURA
 * deja ver de cerca a los otros cuatro, y la nota bajo la gráfica lo sugiere
 * cuando un solo centro domina.
 *
 * La agregación (día, semana ISO que empieza en lunes, mes) se hace aquí con
 * los conteos diarios que manda el servidor: son unos cientos de pares y
 * cambiar de granularidad no debe esperar a la base.
 *
 * Se dibuja en píxeles reales (se mide el contenedor) para que trazo y texto
 * de los ejes conserven su tamaño en cualquier ancho; en móvil se eligen menos
 * etiquetas en lugar de encogerlas.
 */

export type SerieCentro = {
  clave: string;
  nombre: string;
  color: string;
  /** Conteo diario ["AAAA-MM-DD", n]. */
  dias: [string, number][];
};

type Granularidad = "dia" | "semana" | "mes";

const OPCIONES: { valor: Granularidad; etiqueta: string; nombre: string }[] = [
  { valor: "dia", etiqueta: "Día", nombre: "día" },
  { valor: "semana", etiqueta: "Semana", nombre: "semana" },
  { valor: "mes", etiqueta: "Mes", nombre: "mes" },
];

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const GRIS = "#6e6e73"; // secundario de macOS, 5:1 sobre blanco (AA)
const REJILLA = "rgba(0,0,0,0.07)";

const cifra = (n: number) => n.toLocaleString("es-CO");

// ── Fechas en UTC: las claves son días de calendario, el huso no debe moverlas ──
const aUTC = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
function sumarDias(d: string, n: number) {
  const x = aUTC(d);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}
/** Lunes de la semana ISO del día dado. */
function lunes(d: string) {
  const dia = (aUTC(d).getUTCDay() + 6) % 7;
  return sumarDias(d, -dia);
}
function clavePeriodo(d: string, g: Granularidad) {
  if (g === "dia") return d;
  if (g === "semana") return lunes(d);
  return d.slice(0, 7);
}
function siguiente(k: string, g: Granularidad) {
  if (g === "dia") return sumarDias(k, 1);
  if (g === "semana") return sumarDias(k, 7);
  const [a, m] = k.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

/** Texto largo del periodo para el tooltip y el lector de pantalla. */
function nombrePeriodo(k: string, g: Granularidad) {
  if (g === "mes") {
    const [a, m] = k.split("-");
    return `${MESES_LARGOS[Number(m) - 1]} ${a}`;
  }
  const d = aUTC(k);
  if (g === "dia") {
    return d.toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }
  const fin = aUTC(sumarDias(k, 6));
  const mismoMes = d.getUTCMonth() === fin.getUTCMonth();
  const desde = mismoMes ? `${d.getUTCDate()}` : `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
  return `Semana del ${desde} al ${fin.getUTCDate()} ${MESES[fin.getUTCMonth()]} ${fin.getUTCFullYear()}`;
}

/** Máximo y paso "redondos" del eje Y (1, 2, 2,5 o 5 por potencia de diez), unas cuatro divisiones. */
function escalaY(max: number) {
  if (max <= 0) return { tope: 4, paso: 1 };
  const bruto = max / 4;
  const base = 10 ** Math.floor(Math.log10(bruto));
  const paso = ([1, 2, 2.5, 5, 10].find((f) => f * base >= bruto) ?? 10) * base;
  // Pasos enteros: no hay "medio registro".
  const pasoEntero = Math.max(1, Math.round(paso));
  return { tope: Math.ceil(max / pasoEntero) * pasoEntero, paso: pasoEntero };
}

const MARGEN = { izq: 44, der: 14, sup: 14, inf: 30 };

export function EvolucionCentros({ centros, hoy }: { centros: SerieCentro[]; hoy: string }) {
  // Semana por defecto: por día hay 185 días con registros repartidos en más de
  // un año y la línea diaria es casi todo ceros y picos sueltos; por mes solo
  // quedan trece puntos y se pierde cuándo arrancó o se apagó un centro.
  const [gran, setGran] = useState<Granularidad>("semana");
  const [ocultos, setOcultos] = useState<Set<string>>(() => new Set());
  const [activo, setActivo] = useState<number | null>(null);
  const [resalte, setResalte] = useState<string | null>(null);
  const [ancho, setAncho] = useState(0);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Periodos continuos desde el primero con datos hasta el que contiene hoy:
  // los huecos valen cero y un centro que se apagó se ve caer.
  const { periodos, valores } = useMemo(() => {
    let primero: string | null = null;
    for (const c of centros) if (c.dias.length && (!primero || c.dias[0][0] < primero)) primero = c.dias[0][0];
    if (!primero) return { periodos: [] as string[], valores: new Map<string, number[]>() };
    const fin = clavePeriodo(hoy > primero ? hoy : primero, gran);
    const lista: string[] = [];
    for (let k = clavePeriodo(primero, gran); k <= fin; k = siguiente(k, gran)) lista.push(k);
    const indice = new Map(lista.map((k, i) => [k, i]));
    const vals = new Map<string, number[]>();
    for (const c of centros) {
      const arr = new Array<number>(lista.length).fill(0);
      for (const [d, n] of c.dias) {
        const i = indice.get(clavePeriodo(d, gran));
        if (i !== undefined) arr[i] += n;
      }
      vals.set(c.clave, arr);
    }
    return { periodos: lista, valores: vals };
  }, [centros, gran, hoy]);

  const visibles = centros.filter((c) => !ocultos.has(c.clave));
  const n = periodos.length;
  const maximo = Math.max(0, ...visibles.flatMap((c) => valores.get(c.clave) ?? []));
  const { tope, paso: pasoY } = escalaY(maximo);

  const alto = ancho && ancho < 520 ? 240 : 300;
  const anchoUtil = Math.max(1, ancho - MARGEN.izq - MARGEN.der);
  const altoUtil = alto - MARGEN.sup - MARGEN.inf;
  const pasoX = n > 1 ? anchoUtil / (n - 1) : 0;
  const x = (i: number) => MARGEN.izq + (n > 1 ? i * pasoX : anchoUtil / 2);
  const y = (v: number) => MARGEN.sup + altoUtil - (v / tope) * altoUtil;

  // Si el índice activo quedó fuera al cambiar de granularidad, se descarta.
  const indiceActivo = activo !== null && activo < n ? activo : null;

  // Etiquetas del eje X: inicio de cada mes (o cada mes en la vista mensual),
  // aclarando el año en enero y en la primera. Se saltan meses si no caben.
  const marcasX = useMemo(() => {
    const cand: number[] = [];
    let mesPrevio = "";
    periodos.forEach((k, i) => {
      const mes = k.slice(0, 7);
      if (mes !== mesPrevio) cand.push(i);
      mesPrevio = mes;
    });
    const sep = cand.length > 1 && n > 1 ? ((cand[cand.length - 1] - cand[0]) / (cand.length - 1)) * (anchoUtil / (n - 1)) : anchoUtil;
    const salto = Math.max(1, Math.ceil(58 / Math.max(1, sep)));
    return cand
      .filter((_, j) => j % salto === 0)
      .map((i, j) => {
        const [a, m] = periodos[i].split("-");
        const conAno = j === 0 || m === "01";
        return { i, texto: conAno ? `${MESES[Number(m) - 1]} ${a}` : MESES[Number(m) - 1] };
      });
  }, [periodos, n, anchoUtil]);

  const marcasY: number[] = [];
  for (let v = 0; v <= tope; v += pasoY) marcasY.push(v);

  const trazo = gran === "dia" ? 1.5 : 2;
  const nombreGran = OPCIONES.find((o) => o.valor === gran)!.nombre;
  const enCurso = n ? clavePeriodo(hoy, gran) === periodos[n - 1] : false;

  // Centro que domina lo visible: si pasa del 60 %, se sugiere ocultarlo.
  const totales = visibles.map((c) => ({ c, t: (valores.get(c.clave) ?? []).reduce((s, v) => s + v, 0) }));
  const sumaVisible = totales.reduce((s, x) => s + x.t, 0);
  const dominante = totales.length > 1 ? totales.reduce((a, b) => (b.t > a.t ? b : a)) : null;
  const domina = dominante && sumaVisible && dominante.t / sumaVisible > 0.6 ? dominante : null;

  const resumenAria = n
    ? `Gráfica de líneas: registros por ${nombreGran} en cada centro, de ${nombrePeriodo(periodos[0], gran)} a ${nombrePeriodo(periodos[n - 1], gran)}. ${
        totales.length
          ? totales
              .map(({ c, t }) => {
                const arr = valores.get(c.clave) ?? [];
                const iMax = arr.indexOf(Math.max(...arr));
                return `${c.nombre}: ${cifra(t)} registros, máximo ${cifra(arr[iMax] ?? 0)} en ${nombrePeriodo(periodos[iMax], gran)}`;
              })
              .join(". ")
          : "Todos los centros están ocultos."
      }`
    : "Sin registros con fecha";

  function indiceCercano(e: PointerEvent<SVGRectElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (n <= 1) return 0;
    return Math.min(n - 1, Math.max(0, Math.round(px / pasoX)));
  }

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (!n) return;
    const actual = indiceActivo ?? n - 1;
    let nuevo: number | null = null;
    if (e.key === "ArrowLeft") nuevo = Math.max(0, actual - (indiceActivo === null ? 0 : 1));
    else if (e.key === "ArrowRight") nuevo = Math.min(n - 1, actual + (indiceActivo === null ? 0 : 1));
    else if (e.key === "Home") nuevo = 0;
    else if (e.key === "End") nuevo = n - 1;
    else if (e.key === "Escape") {
      setActivo(null);
      return;
    } else return;
    e.preventDefault();
    setActivo(nuevo);
  }

  function alternar(clave: string) {
    setOcultos((prev) => {
      const s = new Set(prev);
      if (s.has(clave)) s.delete(clave);
      else s.add(clave);
      return s;
    });
  }

  // Filas del tooltip: de mayor a menor en ese periodo, que es como se lee una comparación.
  const filasTooltip =
    indiceActivo !== null
      ? visibles
          .map((c) => ({ c, v: valores.get(c.clave)?.[indiceActivo] ?? 0 }))
          .sort((a, b) => b.v - a.v)
      : [];
  const totalActivo = filasTooltip.reduce((s, f) => s + f.v, 0);
  const tooltipIzq =
    indiceActivo !== null ? (x(indiceActivo) > ancho - 220 ? Math.max(4, x(indiceActivo) - 212) : x(indiceActivo) + 12) : 0;
  const textoActivo =
    indiceActivo !== null
      ? `${nombrePeriodo(periodos[indiceActivo], gran)}${indiceActivo === n - 1 && enCurso ? " (en curso)" : ""}: ${filasTooltip
          .map((f) => `${f.c.nombre} ${cifra(f.v)}`)
          .join(", ")}; total ${cifra(totalActivo)}`
      : "";

  return (
    <section className="mac-grupo min-w-0 p-4 sm:p-5" aria-labelledby="evolucion-centros">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id="evolucion-centros" className="text-[13px] font-semibold text-heading">
            Evolución de registros por centro
          </h2>
          <p className="mt-0.5 text-[12px] text-ink-soft">Registros por {nombreGran}. Pasa el cursor o usa las flechas para ver cada periodo.</p>
        </div>
        <div className="mac-segmentado" role="group" aria-label="Agrupar registros por">
          {OPCIONES.map((o) => (
            <button
              key={o.valor}
              type="button"
              className="mac-segmento"
              aria-pressed={gran === o.valor}
              onClick={() => {
                setGran(o.valor);
                setActivo(null);
              }}
            >
              {o.etiqueta}
            </button>
          ))}
        </div>
      </div>

      {/* Leyenda interactiva: cada centro es un botón que lo muestra u oculta. */}
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Centros en la gráfica">
        {centros.map((c) => {
          const visible = !ocultos.has(c.clave);
          return (
            <li key={c.clave}>
              <button
                type="button"
                aria-pressed={visible}
                onClick={() => alternar(c.clave)}
                onPointerEnter={() => visible && setResalte(c.clave)}
                onPointerLeave={() => setResalte(null)}
                onFocus={() => visible && setResalte(c.clave)}
                onBlur={() => setResalte(null)}
                className={`leyenda-centro ${visible ? "" : "leyenda-centro-oculto"}`}
                title={visible ? `Ocultar ${c.nombre}` : `Mostrar ${c.nombre}`}
              >
                <span className="h-[3px] w-3.5 shrink-0 rounded-full" style={{ background: visible ? c.color : "#c7c7cc" }} aria-hidden />
                {c.nombre}
              </button>
            </li>
          );
        })}
        {ocultos.size ? (
          <li>
            <button type="button" className="leyenda-centro text-[var(--mac-acento)]" onClick={() => setOcultos(new Set())}>
              Mostrar todos
            </button>
          </li>
        ) : null}
      </ul>

      <div
        ref={caja}
        className="grafica-lienzo relative mt-3 outline-none"
        style={{ height: alto }}
        tabIndex={0}
        aria-label="Gráfica de evolución. Flechas izquierda y derecha para recorrer los periodos, Inicio y Fin para ir a los extremos, Escape para cerrar el detalle."
        onKeyDown={teclas}
        onFocus={() => indiceActivo === null && n && setActivo(n - 1)}
        onBlur={() => setActivo(null)}
      >
        {ancho > 0 && n ? (
          <svg width={ancho} height={alto} role="img" aria-label={resumenAria} className="block overflow-visible">
            {/* Cuadrícula tenue y eje Y con valores redondos. */}
            {marcasY.map((v) => (
              <g key={v}>
                <line x1={MARGEN.izq} x2={ancho - MARGEN.der} y1={y(v)} y2={y(v)} stroke={v === 0 ? "rgba(0,0,0,0.18)" : REJILLA} />
                <text x={MARGEN.izq - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={GRIS} className="tabular-nums">
                  {cifra(v)}
                </text>
              </g>
            ))}
            {marcasX.map((m) => (
              <g key={m.i}>
                <line x1={x(m.i)} x2={x(m.i)} y1={MARGEN.sup + altoUtil} y2={MARGEN.sup + altoUtil + 4} stroke="rgba(0,0,0,0.18)" />
                <text x={x(m.i)} y={alto - 8} textAnchor="middle" fontSize={11} fill={GRIS}>
                  {m.texto}
                </text>
              </g>
            ))}

            {indiceActivo !== null ? (
              <line x1={x(indiceActivo)} x2={x(indiceActivo)} y1={MARGEN.sup} y2={MARGEN.sup + altoUtil} stroke="rgba(0,0,0,0.22)" strokeDasharray="3 3" />
            ) : null}

            {visibles.map((c) => {
              const arr = valores.get(c.clave) ?? [];
              const d = arr.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
              const tenue = resalte !== null && resalte !== c.clave;
              return (
                <path
                  key={c.clave}
                  d={d}
                  fill="none"
                  stroke={c.color}
                  strokeWidth={resalte === c.clave ? trazo + 0.75 : trazo}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={tenue ? 0.18 : 1}
                  className="grafica-linea"
                />
              );
            })}

            {/* Puntos del periodo activo con anillo blanco, para leerlos sobre otras líneas. */}
            {indiceActivo !== null
              ? visibles.map((c) => (
                  <circle
                    key={c.clave}
                    cx={x(indiceActivo)}
                    cy={y(valores.get(c.clave)?.[indiceActivo] ?? 0)}
                    r={4}
                    fill={c.color}
                    stroke="white"
                    strokeWidth={2}
                    className="grafica-activo"
                  />
                ))
              : null}

            {/* Zona de captura más grande que las líneas: no hay que apuntar a un trazo de 2 px. */}
            <rect
              x={MARGEN.izq}
              y={0}
              width={anchoUtil}
              height={alto}
              fill="transparent"
              onPointerMove={(e) => setActivo(indiceCercano(e))}
              onPointerDown={(e) => setActivo(indiceCercano(e))}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") setActivo(null);
              }}
            />
          </svg>
        ) : null}

        {n && !visibles.length ? (
          <p className="absolute inset-0 flex items-center justify-center text-[13px] text-ink-soft">
            Todos los centros están ocultos. Elige uno en la leyenda.
          </p>
        ) : null}
        {!n ? <p className="absolute inset-0 flex items-center justify-center text-[13px] text-ink-soft">Aún no hay registros con fecha.</p> : null}

        {indiceActivo !== null && filasTooltip.length ? (
          <div className="grafica-tooltip" style={{ left: tooltipIzq, top: MARGEN.sup }} aria-hidden>
            <p className="text-[11.5px] font-semibold text-heading first-letter:uppercase">
              {nombrePeriodo(periodos[indiceActivo], gran)}
              {indiceActivo === n - 1 && enCurso ? <span className="font-normal text-ink-soft"> · en curso</span> : null}
            </p>
            <ul className="mt-1.5 space-y-0.5">
              {filasTooltip.map(({ c, v }) => (
                <li key={c.clave} className="flex items-center justify-between gap-4 text-[12px]">
                  <span className="flex items-center gap-1.5 text-heading">
                    <span className="size-2 rounded-full" style={{ background: c.color }} />
                    {c.nombre}
                  </span>
                  <span className="font-semibold text-heading tabular-nums">{cifra(v)}</span>
                </li>
              ))}
            </ul>
            {filasTooltip.length > 1 ? (
              <p className="mt-1.5 flex justify-between gap-4 border-t border-[var(--mac-separador)] pt-1.5 text-[12px] text-ink-soft">
                Total <span className="font-semibold text-heading tabular-nums">{cifra(totalActivo)}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Lo mismo que el tooltip, para lectores de pantalla al recorrer con el teclado. */}
      <p className="sr-only" aria-live="polite">
        {textoActivo}
      </p>

      {domina ? (
        <p className="mt-2 text-[11.5px] text-ink-soft">
          {domina.c.nombre} concentra el {Math.round((domina.t / sumaVisible) * 100)} % de lo visible: ocúltalo en la leyenda para ver de cerca a los
          demás centros.
        </p>
      ) : null}
    </section>
  );
}
