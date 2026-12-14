"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Download, FileDown, LoaderCircle, Printer, ShieldCheck, X } from "lucide-react";
import {
  COLUMNAS_RECOMENDADAS,
  columnasImpresas,
  disenoEfectivo,
  estimarPaginas,
  LIMITE_IMPRESION,
  MAX_COLUMNAS_TABLA,
  tablaCabe,
  type Diseno,
  type Orientacion,
  type Papel,
} from "../../lib/impresion";
import { campo, etiqueta } from "./Filtros";
import { leerMarca, useDialogo } from "./useDialogo";

type Geo = { departamento: string; municipios: string[] };
type Columna = { clave: string; titulo: string; identifica: boolean };
type ValoresFiltro = { nivel?: string; departamento?: string; municipio?: string; desde?: string; hasta?: string };
type Previa = { qs: string; columnas: string[]; filas: string[][]; total: number } | { qs: string; error: string };

/** Espera tras el último cambio antes de pedir la vista previa: escribir una fecha no lanza diez consultas. */
const ESPERA_MS = 350;

/** Fecha de hoy en Colombia, AAAA-MM-DD, para el nombre del archivo. */
function hoyBogota() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

type Formato = "csv" | "pdf";

const CLAVES_FILTRO = ["desde", "hasta", "nivel", "departamento", "municipio"] as const;

/** Query de los filtros, en orden fijo: sirve para la previa y para comparar con los de la página. */
function queryFiltros(f: ValoresFiltro) {
  const p = new URLSearchParams();
  for (const k of CLAVES_FILTRO) {
    if (f[k]) p.set(k, f[k]!);
  }
  return p;
}

/**
 * Botón "Exportar" del visor y su panel: en la misma vista se elige el
 * formato (CSV o PDF), se ajustan los filtros, se eligen las columnas y se ve
 * una vista previa antes de bajar el archivo o imprimirlo.
 *
 * El filtrado y el formato se hacen en el servidor (rutas `previa`,
 * `descargar` e `imprimir`, todas con `tablaDescarga`): este componente sólo
 * arma la query. Así la vista previa, el CSV y el PDF no pueden diferir.
 *
 * `variante` sólo cambia el botón: el primario va en la cabecera de la página
 * y el secundario, como enlace discreto, encima de la lista de registros, que
 * es donde se busca cuando ya se está mirando la tabla. Cada uno abre su
 * propia copia del mismo panel.
 */
export function PanelDescarga({
  variante = "primario",
  ...props
}: {
  slug: string;
  geo: Geo[];
  rango: { min: string | null; max: string | null };
  valores: ValoresFiltro;
  columnas: Columna[];
  /** Registros que muestra la tabla de la página con sus filtros, para contrastarlo con el total del panel. */
  totalPagina: number;
  variante?: "primario" | "secundario";
}) {
  const boton = useRef<HTMLButtonElement>(null);
  // Estilo de marca copiado al abrir; null mientras está cerrado.
  const [marca, setMarca] = useState<CSSProperties | null>(null);

  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={() => setMarca(leerMarca(boton.current))}
        aria-haspopup="dialog"
        className={
          variante === "primario"
            ? "inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--t-primario)] px-4 text-sm font-semibold text-white shadow-sm hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--t-primario)]"
            : "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-[var(--t-primario)] underline-offset-2 hover:underline"
        }
      >
        {variante === "primario" ? (
          <FileDown className="size-4" strokeWidth={2} aria-hidden />
        ) : (
          <Printer className="size-4" strokeWidth={2} aria-hidden />
        )}
        {variante === "primario" ? "Exportar" : "Exportar o imprimir"}
      </button>
      {marca ? <Panel {...props} marca={marca} disparador={boton} cerrar={() => setMarca(null)} /> : null}
    </>
  );
}

function Panel({
  slug,
  geo,
  rango,
  valores,
  columnas,
  totalPagina,
  marca,
  disparador,
  cerrar,
}: {
  slug: string;
  geo: Geo[];
  rango: { min: string | null; max: string | null };
  valores: ValoresFiltro;
  columnas: Columna[];
  totalPagina: number;
  marca: CSSProperties;
  disparador: RefObject<HTMLElement | null>;
  cerrar: () => void;
}) {
  const caja = useDialogo(true, cerrar, disparador);
  const idTitulo = useId();
  const idAviso = useId();
  const nombreFormato = useId();

  // Arranca con los filtros que tiene la página en ese momento.
  const [f, setF] = useState<ValoresFiltro>(valores);
  const [elegidas, setElegidas] = useState<Set<string>>(() => new Set(columnas.map((c) => c.clave)));
  const [sep, setSep] = useState<";" | ",">(";");
  const [formato, setFormato] = useState<Formato>("csv");
  // Horizontal por defecto: con más de seis o siete columnas una hoja vertical se queda corta.
  const [orientacion, setOrientacion] = useState<Orientacion>("horizontal");
  // A4 por defecto: es el papel de casi todas las impresoras de oficina en Colombia (ver `Papel`).
  const [papel, setPapel] = useState<Papel>("a4");
  // Lo que pide el usuario; si la tabla no cabe se imprimen fichas (`disenoEfectivo`).
  const [diseno, setDiseno] = useState<Diseno>("tabla");
  const [docTexto, setDocTexto] = useState(false);
  const router = useRouter();
  const [aplicando, iniciarAplicar] = useTransition();
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [aviso, setAviso] = useState("");

  const municipios = geo.find((g) => g.departamento === f.departamento)?.municipios ?? [];
  const claves = useMemo(() => columnas.filter((c) => elegidas.has(c.clave)).map((c) => c.clave), [columnas, elegidas]);
  const conIdentificacion = columnas.some((c) => c.identifica && elegidas.has(c.clave));

  // Query común a la previa y a la descarga, en el orden del catálogo.
  const qs = useMemo(() => {
    const p = queryFiltros(f);
    p.set("columnas", claves.join(","));
    return p.toString();
  }, [f, claves]);
  // Si los filtros del panel ya no son los de la página, los totales difieren y se dice.
  const filtrosPanel = queryFiltros(f).toString();
  const filtrosDistintos = filtrosPanel !== queryFiltros(valores).toString();

  // Columnas en papel (ya combinadas) y diseño que de verdad se imprime.
  const impresas = useMemo(() => columnasImpresas(claves), [claves]);
  const cabe = tablaCabe(impresas.length, orientacion);
  const disenoFinal = disenoEfectivo(diseno, impresas.length, orientacion);
  const recomendadas = columnas.filter((c) => COLUMNAS_RECOMENDADAS.includes(c.clave)).map((c) => c.clave);
  const esRecomendadas = claves.length === recomendadas.length && recomendadas.every((c) => elegidas.has(c));

  // La previa en pantalla corresponde a otra selección: se está actualizando.
  // Se deriva en vez de guardarse, y mientras tanto la tabla anterior sigue a
  // la vista (atenuada) para que no parpadee.
  const pendiente = claves.length > 0 && previa?.qs !== qs;

  useEffect(() => {
    if (!claves.length) return;
    const control = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        const r = await fetch(`/portal/${slug}/registros/previa?${qs}`, { signal: control.signal, cache: "no-store" });
        if (!r.ok) throw new Error(r.status === 401 ? "Sin permiso para ver registros." : "No se pudo cargar la vista previa.");
        const d = (await r.json()) as { columnas: string[]; filas: string[][]; total: number };
        setPrevia({ qs, ...d });
      } catch (e) {
        if (control.signal.aborted) return;
        setPrevia({ qs, error: e instanceof Error ? e.message : "No se pudo cargar la vista previa." });
      }
    }, ESPERA_MS);
    return () => {
      window.clearTimeout(t);
      control.abort();
    };
  }, [qs, slug, claves.length]);

  const datos = previa && "filas" in previa ? previa : null;
  const error = previa && "error" in previa && !pendiente ? previa.error : "";
  const nombreArchivo = `registros_${slug}_${hoyBogota()}.csv`;
  const listo = !!datos && !pendiente && datos.total > 0;
  const excedePdf = !!datos && datos.total > LIMITE_IMPRESION;
  const paginas = datos ? estimarPaginas(datos.total, claves, { orientacion, papel, diseno: disenoFinal }) : 0;
  const conDocumento = elegidas.has("documento");

  const descargar = () => {
    if (!listo) return;
    const url = `/portal/${slug}/registros/descargar?${qs}&sep=${encodeURIComponent(sep)}${docTexto && conDocumento ? "&doctexto=1" : ""}`;
    Object.assign(document.createElement("a"), { href: url, download: nombreArchivo }).click();
    setAviso(`Descarga iniciada: ${nombreArchivo}`);
  };

  /*
   * El PDF lo hace el navegador: se abre la página de impresión en otra
   * pestaña con la misma query y ella lanza el diálogo de imprimir (`auto=1`),
   * donde se elige "Guardar como PDF". Así no hace falta ninguna librería.
   */
  const imprimir = () => {
    if (!listo || excedePdf) return;
    const url = `/portal/${slug}/registros/imprimir?${qs}&orientacion=${orientacion}&papel=${papel}&diseno=${disenoFinal}&auto=1`;
    // Enlace con clic en vez de `window.open`: nace del clic del usuario y los
    // bloqueadores de ventanas emergentes no lo frenan.
    Object.assign(document.createElement("a"), { href: url, target: "_blank", rel: "noopener" }).click();
    setAviso("Se abrió la hoja de impresión en una pestaña nueva.");
  };

  const cambiar = (k: keyof ValoresFiltro, v: string) =>
    setF((prev) => {
      const sig = { ...prev, [k]: v || undefined };
      // El municipio depende del departamento, como en los filtros de la página.
      if (k === "departamento") sig.municipio = undefined;
      return sig;
    });

  const presetSinId = () => setElegidas(new Set(columnas.filter((c) => !c.identifica).map((c) => c.clave)));
  const presetImprimir = () => {
    setElegidas(new Set(recomendadas));
    setDiseno("tabla");
  };

  /*
   * Lleva los filtros del panel a la tabla de la página. Es un botón y no una
   * pregunta al cerrar: el panel se usa a menudo para sacar un subconjunto
   * sin querer cambiar lo que se mira, y un diálogo de confirmación en cada
   * cierre estorbaría. El panel sigue abierto y conserva su estado.
   */
  const aplicarALaTabla = () =>
    iniciarAplicar(() => router.push(`/portal/${slug}/registros${filtrosPanel ? `?${filtrosPanel}` : ""}`, { scroll: false }));
  const esSinId = columnas.every((c) => elegidas.has(c.clave) === !c.identifica);

  const total = datos?.total ?? 0;
  const textoBoton = !claves.length
    ? "Elige columnas"
    : formato === "pdf"
      ? "Imprimir / Guardar PDF"
      : datos
        ? `Descargar ${total.toLocaleString("es-CO")} ${total === 1 ? "registro" : "registros"}`
        : "Descargar";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      style={marca}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cerrar();
      }}
    >
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="flex h-dvh w-full min-w-0 flex-col bg-surface shadow-2xl md:w-[min(80rem,calc(100vw-3rem))] md:border-l md:border-hairline"
      >
        <header className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4 lg:px-6">
          <div className="min-w-0">
            <h2 id={idTitulo} className="text-lg font-bold text-heading">
              Exportar registros
            </h2>
            <p className="mt-0.5 text-sm text-body">
              Elige el formato, qué registros y qué columnas llevar, y revisa el resultado antes de bajarlo o imprimirlo.
            </p>
          </div>
          <button
            type="button"
            onClick={cerrar}
            aria-label="Cerrar"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-body hover:bg-surface-muted hover:text-heading"
          >
            <X className="size-5" />
          </button>
        </header>

        {/*
          Selector de formato: radios de verdad (flechas para cambiar, un solo
          tabulador) con aspecto de control segmentado. Va arriba y a todo el
          ancho porque decide qué opciones aparecen debajo.
        */}
        <fieldset className="border-b border-hairline px-5 py-3 lg:px-6">
          <legend className="sr-only">Formato</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1 sm:max-w-xl">
            {(
              [
                ["csv", "CSV", "Archivo para Excel u otras herramientas."],
                ["pdf", "PDF", "Hoja para imprimir o guardar como PDF."],
              ] as const
            ).map(([v, titulo, ayuda]) => (
              <label
                key={v}
                className="flex min-w-0 cursor-pointer flex-col rounded-lg px-3 py-2 text-left text-body has-[:checked]:bg-surface has-[:checked]:text-heading has-[:checked]:shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--t-primario)]"
              >
                <input
                  type="radio"
                  name={nombreFormato}
                  value={v}
                  checked={formato === v}
                  onChange={() => {
                    setFormato(v);
                    setAviso("");
                  }}
                  className="sr-only"
                />
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {v === "csv" ? <Download className="size-4" aria-hidden /> : <Printer className="size-4" aria-hidden />}
                  {titulo}
                </span>
                <span className="text-xs leading-snug">{ayuda}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[23rem_minmax(0,1fr)] lg:overflow-hidden">
          {/* Controles: filtros, columnas y, según el formato, separador u orientación. */}
          <div className="space-y-6 px-5 py-5 lg:overflow-y-auto lg:border-r lg:border-hairline lg:px-6">
            <fieldset>
              <legend className="text-sm font-semibold text-heading">Filtros</legend>
              <p className="mt-0.5 text-xs text-body">Parten de los de la página; cambiarlos aquí no altera la tabla.</p>
              <div className="mt-3 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <label className="block text-xs font-medium text-body">
                  Desde
                  <input
                    type="date"
                    value={f.desde ?? ""}
                    min={rango.min ?? undefined}
                    max={f.hasta ?? rango.max ?? undefined}
                    onChange={(e) => cambiar("desde", e.target.value)}
                    className={`${campo} mt-1.5`}
                  />
                </label>
                <label className="block text-xs font-medium text-body">
                  Hasta
                  <input
                    type="date"
                    value={f.hasta ?? ""}
                    min={f.desde ?? rango.min ?? undefined}
                    max={rango.max ?? undefined}
                    onChange={(e) => cambiar("hasta", e.target.value)}
                    className={`${campo} mt-1.5`}
                  />
                </label>
                <label className="block text-xs font-medium text-body min-[420px]:col-span-2">
                  Nivel de riesgo
                  <select value={f.nivel ?? ""} onChange={(e) => cambiar("nivel", e.target.value)} className={`${campo} mt-1.5`}>
                    <option value="">Todos</option>
                    <option>Riesgo bajo</option>
                    <option>Riesgo moderado</option>
                    <option>Riesgo alto</option>
                  </select>
                </label>
                {geo.length ? (
                  <>
                    <label className="block text-xs font-medium text-body">
                      Departamento
                      <select
                        value={f.departamento ?? ""}
                        onChange={(e) => cambiar("departamento", e.target.value)}
                        className={`${campo} mt-1.5`}
                      >
                        <option value="">Todos</option>
                        {geo.map((g) => (
                          <option key={g.departamento} value={g.departamento}>
                            {etiqueta(g.departamento)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-body">
                      Municipio
                      <select
                        value={f.municipio ?? ""}
                        onChange={(e) => cambiar("municipio", e.target.value)}
                        disabled={!f.departamento}
                        className={`${campo} mt-1.5 disabled:opacity-50`}
                      >
                        <option value="">Todos</option>
                        {municipios.map((m) => (
                          <option key={m} value={m}>
                            {etiqueta(m)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  type="button"
                  onClick={() => setF({})}
                  className="min-h-8 text-xs font-medium text-[var(--t-primario)] underline-offset-2 hover:underline"
                >
                  Quitar filtros
                </button>
                {filtrosDistintos ? (
                  <button
                    type="button"
                    onClick={aplicarALaTabla}
                    disabled={aplicando}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline px-3 text-xs font-medium text-heading hover:border-[var(--t-primario)] disabled:opacity-60"
                  >
                    {aplicando ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : null}
                    Aplicar también a la tabla
                  </button>
                ) : null}
              </div>
            </fieldset>

            {/*
              Las opciones del formato van antes que la lista de columnas: con
              treinta y tantas columnas, debajo quedaban fuera de la vista y el
              diseño o el papel pasaban desapercibidos.
            */}
            {formato === "csv" ? (
              <fieldset>
                <legend className="text-sm font-semibold text-heading">Separador</legend>
                <div className="mt-2 grid gap-2">
                  {(
                    [
                      [";", "Punto y coma (;)", "Lo que abre bien Excel en español."],
                      [",", "Coma (,)", "Para otras herramientas o Excel en inglés."],
                    ] as const
                  ).map(([v, titulo, ayuda]) => (
                    <label
                      key={v}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-hairline px-3 py-2 has-[:checked]:border-[var(--t-primario)]"
                    >
                      <input
                        type="radio"
                        name="separador"
                        value={v}
                        checked={sep === v}
                        onChange={() => setSep(v)}
                        className="mt-0.5 size-4 shrink-0 accent-[var(--t-primario)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm text-heading">{titulo}</span>
                        <span className="block text-xs text-body">{ayuda}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-body">UTF-8 con BOM: las tildes y la ñ se ven bien al abrirlo.</p>
                {/*
                  Opción y no lo de siempre: el ="…" es un truco de Excel. R,
                  Python o una base de datos leen el texto literal, con el igual
                  y las comillas, y habría que limpiarlo.
                */}
                <label
                  className={`mt-3 flex items-start gap-2.5 rounded-lg border border-hairline px-3 py-2 ${conDocumento ? "cursor-pointer has-[:checked]:border-[var(--t-primario)]" : "opacity-60"}`}
                >
                  <input
                    type="checkbox"
                    checked={docTexto && conDocumento}
                    disabled={!conDocumento}
                    onChange={(e) => setDocTexto(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--t-primario)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-heading">Documentos como texto (para Excel)</span>
                    <span className="block text-xs text-body">
                      {conDocumento
                        ? "Excel muestra los documentos largos como 4,30191E+07 y quita ceros a la izquierda. Con esta opción los conserva, pero otras herramientas leerán =\"43019104\"."
                        : "Marca la columna Documento para usar esta opción."}
                    </span>
                  </span>
                </label>
              </fieldset>
            ) : (
              <div className="space-y-5">
                <Opciones
                  leyenda="Diseño"
                  nombre="diseno"
                  valor={disenoFinal}
                  cambiar={setDiseno}
                  opciones={[
                    [
                      "tabla",
                      "Tabla",
                      cabe
                        ? "Una fila por registro."
                        : `Hasta ${MAX_COLUMNAS_TABLA[orientacion]} columnas en papel; ahora son ${impresas.length}.`,
                      !cabe,
                    ],
                    ["fichas", "Fichas", "Un bloque por registro, admite todas las columnas."],
                  ]}
                />
                <Opciones
                  leyenda="Papel"
                  nombre="papel"
                  valor={papel}
                  cambiar={setPapel}
                  opciones={[
                    ["a4", "A4", "El de casi todas las impresoras."],
                    ["carta", "Carta", "21,6 × 27,9 cm."],
                  ]}
                />
                <Opciones
                  leyenda="Orientación de la hoja"
                  nombre="orientacion"
                  valor={orientacion}
                  cambiar={setOrientacion}
                  opciones={[
                    ["horizontal", "Horizontal", "Recomendada: caben más columnas."],
                    ["vertical", "Vertical", "Para pocas columnas."],
                  ]}
                />
                <p className="text-xs text-body">
                  Se imprimen hasta {LIMITE_IMPRESION.toLocaleString("es-CO")} registros. Cada hoja lleva encabezado y
                  número de página; la tabla repite su cabecera y al final va un glosario de columnas.
                </p>
              </div>
            )}

            <fieldset>
              <legend className="flex w-full items-baseline justify-between gap-2 text-sm font-semibold text-heading">
                Columnas
                <span className="text-xs font-normal text-body tabular-nums">
                  {claves.length} de {columnas.length}
                </span>
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setElegidas(new Set(columnas.map((c) => c.clave)))}
                  className="h-8 rounded-lg border border-hairline px-3 text-xs font-medium text-heading hover:border-[var(--t-primario)]"
                >
                  Todas
                </button>
                <button
                  type="button"
                  onClick={() => setElegidas(new Set())}
                  className="h-8 rounded-lg border border-hairline px-3 text-xs font-medium text-heading hover:border-[var(--t-primario)]"
                >
                  Ninguna
                </button>
                <button
                  type="button"
                  onClick={presetSinId}
                  aria-pressed={esSinId}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline px-3 text-xs font-medium text-heading hover:border-[var(--t-primario)] aria-pressed:border-[var(--t-primario)] aria-pressed:bg-[var(--t-suave)]"
                >
                  <ShieldCheck className="size-3.5 text-[var(--t-primario)]" strokeWidth={2.25} />
                  Sin datos de identificación
                </button>
                <button
                  type="button"
                  onClick={presetImprimir}
                  aria-pressed={esRecomendadas}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline px-3 text-xs font-medium text-heading hover:border-[var(--t-primario)] aria-pressed:border-[var(--t-primario)] aria-pressed:bg-[var(--t-suave)]"
                >
                  <Printer className="size-3.5 text-[var(--t-primario)]" strokeWidth={2.25} />
                  Recomendadas para imprimir
                </button>
              </div>
              <p className="mt-1.5 text-xs text-body">
                Sin datos de identificación: para compartir, quita nombre, documento, fecha de nacimiento y quién registró.
                Recomendadas para imprimir: fecha, persona, edad y sexo, lugar, fumador, EPOC, probabilidad, nivel y quién
                registró, en una tabla que cabe en la hoja.
              </p>
              {/*
                Hasta `lg` la lista va en una caja con su propio scroll: con
                treinta y tantas columnas empujaba la vista previa varias
                pantallas hacia abajo en el móvil.
              */}
              <ul className="mt-3 grid max-h-64 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-hairline p-1 min-[420px]:grid-cols-2 lg:max-h-none lg:grid-cols-1 lg:overflow-visible lg:border-0 lg:p-0">
                {columnas.map((c) => (
                  <li key={c.clave} className="min-w-0">
                    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 text-sm text-heading hover:bg-surface-muted">
                      <input
                        type="checkbox"
                        checked={elegidas.has(c.clave)}
                        onChange={(e) =>
                          setElegidas((prev) => {
                            const s = new Set(prev);
                            if (e.target.checked) s.add(c.clave);
                            else s.delete(c.clave);
                            return s;
                          })
                        }
                        className="size-4 shrink-0 accent-[var(--t-primario)]"
                      />
                      <span className="min-w-0 flex-1 truncate" title={c.titulo}>
                        {c.titulo}
                      </span>
                      {c.identifica ? (
                        <span className="shrink-0 rounded-full bg-riesgo-alto-suave px-2 py-0.5 text-[11px] font-medium text-riesgo-alto">
                          Identifica
                        </span>
                      ) : null}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>

          {/* Vista previa. */}
          <section aria-labelledby={`${idTitulo}-previa`} className="flex min-w-0 flex-col px-5 pb-5 lg:min-h-0 lg:px-6 lg:pt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 id={`${idTitulo}-previa`} className="text-sm font-semibold text-heading">
                Vista previa
              </h3>
              <p className="text-xs text-body" aria-live="polite">
                {pendiente ? (
                  <span className="inline-flex items-center gap-1.5">
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                    Actualizando…
                  </span>
                ) : datos ? (
                  <>
                    <strong className="font-semibold text-heading tabular-nums">{datos.total.toLocaleString("es-CO")}</strong>{" "}
                    {datos.total === 1 ? "registro" : "registros"} en total
                    {datos.total > datos.filas.length ? `, se muestran los primeros ${datos.filas.length}` : ""}
                    {filtrosDistintos ? (
                      <span className="block">
                        Con los filtros del panel. La tabla de la página muestra {totalPagina.toLocaleString("es-CO")} con los
                        suyos.
                      </span>
                    ) : null}
                  </>
                ) : null}
              </p>
            </div>

            {conIdentificacion ? (
              <p className="mt-2 rounded-lg bg-riesgo-alto-suave px-3 py-2 text-xs text-heading">
                {formato === "pdf" ? "La hoja incluye" : "El archivo incluye"} datos que identifican a pacientes. Guárdalo en un
                lugar seguro y no lo compartas fuera de la institución.
              </p>
            ) : null}
            {formato === "pdf" && excedePdf && !pendiente ? (
              <p role="alert" className="mt-2 rounded-lg border border-riesgo-moderado/40 bg-riesgo-moderado-suave px-3 py-2 text-xs text-heading">
                Son {total.toLocaleString("es-CO")} registros y se imprimen como mucho {LIMITE_IMPRESION.toLocaleString("es-CO")}.
                Acota con fechas, nivel o lugar, o descárgalos en CSV.
              </p>
            ) : null}
            {/*
              Demasiadas columnas para una tabla legible: se dice con números y
              se ofrecen las dos salidas. Mientras tanto se imprimirían fichas
              (`disenoEfectivo`), nunca una tabla de sílabas partidas.
            */}
            {formato === "pdf" && claves.length && diseno === "tabla" && !cabe ? (
              <div role="status" className="mt-2 rounded-lg border border-riesgo-moderado/40 bg-riesgo-moderado-suave px-3 py-2 text-xs text-heading">
                <p>
                  {claves.length} columnas son {impresas.length} en papel (ya combinadas) y una tabla en hoja {orientacion}{" "}
                  admite {MAX_COLUMNAS_TABLA[orientacion]} sin partir palabras. Se imprimirá en fichas, salvo que reduzcas
                  las columnas.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={presetImprimir}
                    className="inline-flex min-h-8 items-center rounded-lg bg-surface px-3 text-xs font-medium text-heading shadow-sm hover:opacity-90"
                  >
                    Usar columnas recomendadas para imprimir
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiseno("fichas")}
                    className="inline-flex min-h-8 items-center rounded-lg bg-surface px-3 text-xs font-medium text-heading shadow-sm hover:opacity-90"
                  >
                    Seguir con fichas
                  </button>
                </div>
              </div>
            ) : null}
            {formato === "pdf" && claves.length ? (
              <p className="mt-2 text-xs text-body">
                En papel, {disenoFinal === "tabla" ? "tabla" : "fichas"} con {impresas.length}{" "}
                {impresas.length === 1 ? "columna" : "columnas"}: {impresas.map((c) => c.titulo).join(", ")}. La vista previa
                muestra los datos como en el CSV.
              </p>
            ) : null}

            <div className="mt-3 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
              {!claves.length ? (
                <p className="rounded-xl border border-dashed border-hairline px-4 py-10 text-center text-sm text-body">
                  Marca al menos una columna para ver el archivo.
                </p>
              ) : error ? (
                <p role="alert" className="rounded-xl border border-riesgo-alto/40 bg-riesgo-alto-suave px-4 py-6 text-center text-sm text-heading">
                  {error}
                </p>
              ) : datos && !datos.filas.length && !pendiente ? (
                <p className="rounded-xl border border-dashed border-hairline px-4 py-10 text-center text-sm text-body">
                  No hay registros con estos filtros.
                </p>
              ) : datos ? (
                <div
                  tabIndex={0}
                  aria-label={formato === "pdf" ? "Vista previa de la hoja, primeras filas" : "Vista previa del archivo, primeras filas"}
                  aria-busy={pendiente}
                  className={`max-h-[26rem] min-h-0 overflow-auto rounded-xl border border-hairline transition-opacity lg:max-h-none lg:flex-1 ${pendiente ? "opacity-60" : ""}`}
                >
                  <table className="min-w-full text-left text-[13px]">
                    <thead>
                      <tr>
                        {datos.columnas.map((c) => (
                          <th
                            key={c}
                            scope="col"
                            className="sticky top-0 z-10 border-b border-hairline bg-surface-muted px-3 py-2 align-bottom text-xs font-medium text-body"
                          >
                            {/* Dos líneas como máximo: un título largo no debe estirar toda la cabecera. */}
                            <span className="line-clamp-2 w-max max-w-[11rem]" title={c}>
                              {c}
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {datos.filas.map((fila, i) => (
                        <tr key={i}>
                          {fila.map((v, j) => (
                            <td key={j} className="px-3 py-1.5 whitespace-nowrap text-heading tabular-nums">
                              <span className="block max-w-[16rem] truncate" title={v}>
                                {v}
                              </span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-hairline px-4 py-10 text-sm text-body">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                  Cargando vista previa…
                </div>
              )}
            </div>
          </section>
        </div>

        <footer className="flex flex-col gap-3 border-t border-hairline px-5 py-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
          {formato === "csv" ? (
            <p className="min-w-0 text-xs text-body">
              <span className="block truncate font-medium text-heading" title={nombreArchivo}>
                {nombreArchivo}
              </span>
              <span id={idAviso} aria-live="polite">
                {aviso || `Separador ${sep === ";" ? "punto y coma" : "coma"}, UTF-8 con BOM.`}
              </span>
            </p>
          ) : (
            <p className="min-w-0 text-xs text-body">
              <span className="block font-medium text-heading tabular-nums">
                {datos && !pendiente
                  ? `${total.toLocaleString("es-CO")} ${total === 1 ? "registro" : "registros"}, unas ${paginas} ${paginas === 1 ? "página" : "páginas"} ${papel === "a4" ? "A4" : "carta"} en ${disenoFinal}`
                  : "Calculando páginas…"}
              </span>
              <span id={idAviso} aria-live="polite">
                {aviso || "Se abre en una pestaña nueva: en el destino elige “Guardar como PDF”."}
              </span>
            </p>
          )}
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={cerrar}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-hairline px-4 text-sm font-medium text-heading hover:bg-surface-muted"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={formato === "pdf" ? imprimir : descargar}
              disabled={!listo || (formato === "pdf" && excedePdf)}
              aria-describedby={idAviso}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--t-primario)] px-4 text-sm font-medium text-white tabular-nums hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              {pendiente ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
              ) : formato === "pdf" ? (
                <Printer className="size-4" strokeWidth={2} aria-hidden />
              ) : (
                <Download className="size-4" strokeWidth={2} />
              )}
              {textoBoton}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Grupo de radios con aspecto de tarjeta, para las opciones del PDF. Una
 * opción puede ir desactivada con su motivo en la ayuda (la tabla cuando no
 * cabe).
 */
function Opciones<T extends string>({
  leyenda,
  nombre,
  valor,
  cambiar,
  opciones,
}: {
  leyenda: string;
  nombre: string;
  valor: T;
  cambiar: (v: T) => void;
  opciones: readonly (readonly [T, string, string, boolean?])[];
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-heading">{leyenda}</legend>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {opciones.map(([v, titulo, ayuda, desactivada]) => (
          <label
            key={v}
            className={`flex items-start gap-2.5 rounded-lg border border-hairline px-3 py-2 has-[:checked]:border-[var(--t-primario)] ${desactivada ? "opacity-60" : "cursor-pointer"}`}
          >
            <input
              type="radio"
              name={nombre}
              value={v}
              checked={valor === v}
              disabled={desactivada}
              onChange={() => cambiar(v)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--t-primario)]"
            />
            <span className="min-w-0">
              <span className="block text-sm text-heading">{titulo}</span>
              <span className="block text-xs text-body">{ayuda}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
