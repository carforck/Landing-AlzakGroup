import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { BotonImprimir } from "../../../../../../src/components/portal/BotonImprimir";
import {
  ABREV_DOC,
  CABECERA_FICHA,
  celdaImpresa,
  columnasImpresas,
  COLUMNAS_QUE_ENVUELVEN,
  DISENOS,
  disenoEfectivo,
  letraTabla,
  LIMITE_IMPRESION,
  MAX_COLUMNAS_TABLA,
  NIVEL_CORTO,
  ORIENTACIONES,
  PAPEL_CSS,
  PAPELES,
  REJILLA_FICHAS,
  type ColumnaImpresa,
  type Diseno,
  type Orientacion,
  type Papel,
} from "../../../../../../src/lib/impresion";
import { nivelesDescarga, nombreLugar, tablaDescarga, type Conteo, type Filtros } from "../../../../../../src/lib/portal-db";
import { validarPeticion } from "../../../../../../src/lib/portal-descarga";
import { exigirSesion } from "../../../../../../src/lib/sesion";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Imprimir registros",
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Página de impresión de registros: lo que el panel de exportación entrega
 * como PDF a través del diálogo de impresión del navegador (sin librerías de
 * PDF en el servidor).
 *
 * Vive en el grupo de rutas `(impresion)` y no bajo `app/portal/[empresa]/`:
 * así no hereda el layout del portal (barra lateral, bienvenida y logo de
 * fondo), que en una hoja impresa sobran. La URL es la misma
 * (`/portal/<empresa>/registros/imprimir`), de modo que el proxy le pone igual
 * las cabeceras no-store y noindex del portal. Lo que sí hacía el layout por
 * esta página se repite aquí: la sesión (con permiso de `registros`, la
 * empresa sale de ella) y las variables de marca.
 *
 * Filtros y columnas pasan por `validarPeticion`, la misma validación que el
 * CSV y la vista previa, y las filas salen de `tablaDescarga`: lo impreso
 * coincide con la vista previa del panel. En papel cambian la forma (columnas
 * combinadas, abreviaturas, títulos cortos con glosario), no los datos.
 */
export default async function ImprimirRegistrosPage({
  params,
  searchParams,
}: {
  params: Promise<{ empresa: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { empresa: slug } = await params;
  const { empresa } = await exigirSesion(slug, "registros");
  const sp = await searchParams;

  const peticion = await validarPeticion(sp, empresa);
  const orientacion = z
    .enum(ORIENTACIONES as [Orientacion, ...Orientacion[]])
    .catch("horizontal")
    .parse(primero(sp.orientacion));
  const papel = z
    .enum(PAPELES as [Papel, ...Papel[]])
    .catch("a4")
    .parse(primero(sp.papel));
  const auto = primero(sp.auto) === "1";

  // Se piden como mucho LIMITE_IMPRESION filas: si el total pasa del límite no
  // se pinta ninguna (se pide acotar), así que no hace falta traer más.
  const [tabla, niveles] = peticion
    ? await Promise.all([
        tablaDescarga(empresa, peticion.filtros, peticion.columnas, LIMITE_IMPRESION, false),
        nivelesDescarga(empresa, peticion.filtros),
      ])
    : [null, []];
  const excede = !!tabla && tabla.total > LIMITE_IMPRESION;
  const conIdentificacion = !!tabla?.columnas.some((c) => c.identifica);

  const titulos = Object.fromEntries((tabla?.columnas ?? []).map((c) => [c.clave, c.titulo]));
  const cols = tabla ? columnasImpresas(tabla.columnas.map((c) => c.clave), titulos) : [];
  // Sin `diseno` en la URL se elige por el número de columnas en papel. Una
  // tabla pedida que no cabe pasa a fichas: una URL tocada a mano no puede
  // devolver la hoja de sílabas partidas que se quería evitar.
  const pedido = z
    .enum(DISENOS as [Diseno, ...Diseno[]])
    .catch("tabla")
    .parse(primero(sp.diseno));
  const diseno = disenoEfectivo(pedido, cols.length, orientacion);
  const forzadoAFichas = pedido === "tabla" && diseno === "fichas" && !!primero(sp.diseno);

  const corto = empresa.logoCorto ?? empresa.logo;
  const generado = new Date().toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    dateStyle: "long",
    timeStyle: "short",
  });

  // Las mismas variables de marca que pone el layout del portal, que esta página no usa.
  const estilo = {
    "--t-primario": empresa.color.primario,
    "--t-profundo": empresa.color.profundo,
    "--t-acento": empresa.color.acento,
    "--t-suave": empresa.color.suave,
  } as CSSProperties;

  const volver = `/portal/${empresa.slug}/registros`;
  const filas = tabla ? tabla.filas.map((f) => Object.fromEntries(tabla.columnas.map((c, i) => [c.clave, f[i]]))) : [];

  return (
    <div style={estilo} className="min-h-[100svh] bg-surface-muted print:min-h-0 print:bg-white">
      {/*
        Reglas sólo de esta hoja; dependen del papel, la orientación y la
        empresa, por eso van aquí y no en globals.css.

        Encabezado y pie de cada hoja con los margin boxes de `@page` (Chrome
        131 en adelante): empresa, fecha de generación y "Página X de Y" en
        todas las hojas, sin depender de que el usuario active los
        encabezados del navegador, que además ponen la URL.

        Nada de `hyphens` ni `overflow-wrap: anywhere`: sólo se parte línea
        entre palabras, y lo que no debe partirse (fechas, documentos,
        cifras) lleva `white-space: nowrap`. Que la tabla quepa lo garantiza
        el límite de columnas (`MAX_COLUMNAS_TABLA`), no encoger celdas.

        Sin tintes de fondo: el nivel se marca con texto y borde de color, que
        se imprimen aunque "Imprimir fondos" esté desactivado y gastan menos
        tinta.
      */}
      <style>{`
        @page {
          size: ${PAPEL_CSS[papel]} ${orientacion === "horizontal" ? "landscape" : "portrait"};
          margin: 14mm 10mm 13mm;
          @top-left { content: ${textoCss(`${empresa.nombre} · Registros CAPULMON`)}; ${CAJA_MARGEN} font-weight: 600; }
          @top-right { content: ${textoCss(`Generado el ${generado}`)}; ${CAJA_MARGEN} }
          @bottom-left { content: ${textoCss(conIdentificacion ? "Confidencial: datos de salud que identifican a pacientes (Ley 1581 de 2012)." : "Portal CAPULMON, ALZAK Group.")}; ${CAJA_MARGEN} }
          @bottom-right { content: "Página " counter(page) " de " counter(pages); ${CAJA_MARGEN} }
        }
        .hoja-registros {
          color-scheme: light;
          --color-heading: #3a3736; --color-body: #54504f; --color-hairline: #e4e1e0; --color-surface-muted: #f7f6f6;
        }
        .hoja-registros th, .hoja-registros td { hyphens: manual; overflow-wrap: normal; word-break: normal; }
        .hoja-registros .nw { white-space: nowrap; }
        .hoja-registros thead { display: table-header-group; }
        .hoja-registros tr, .hoja-registros .ficha, .hoja-registros .glosario-item { break-inside: avoid; page-break-inside: avoid; }
        .hoja-registros .chip { display: inline-block; border: 1px solid currentColor; border-left-width: 3px; border-radius: 3px; padding: 0 3px; font-weight: 600; line-height: 1.3; white-space: nowrap; }
        .hoja-registros .chip-alto { color: #b03427; }
        .hoja-registros .chip-moderado { color: #94500f; }
        .hoja-registros .chip-bajo { color: #1a6b43; }
        .hoja-registros .fichas { grid-template-columns: repeat(${REJILLA_FICHAS[orientacion].fichas}, minmax(0, 1fr)); }
        .hoja-registros .pares { grid-template-columns: repeat(${REJILLA_FICHAS[orientacion].pares}, minmax(0, 1fr)); }
        @media print {
          html, body { background: #fff !important; }
          /* Ancho mínimo para nombre y lugar: con anchos automáticos el
             navegador los estrechaba hasta tres o cuatro líneas mientras las
             columnas de Sí/No sobraban. */
          .hoja-registros .col-persona { min-width: 30mm; }
          .hoja-registros .col-lugar { min-width: 19mm; }
          .hoja-registros .tabla-impresa { font-size: ${letraTabla(cols.length, orientacion)}; }
          .hoja-registros .fichas { font-size: 8pt; }
          .hoja-registros .glosario { font-size: 7.5pt; }
          .hoja-registros .glosario-lista { columns: ${orientacion === "horizontal" ? 3 : 2}; column-gap: 6mm; }
        }
      `}</style>

      <div className="mx-auto max-w-[110rem] px-4 py-5 sm:px-8 sm:py-8 print:max-w-none print:p-0">
        {/* Barra de acciones: sólo en pantalla. */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href={volver}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-hairline bg-surface px-4 text-sm font-medium text-heading hover:border-[var(--t-primario)]"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Volver a registros
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs text-body">
              Para el PDF, elige <strong className="font-semibold text-heading">Guardar como PDF</strong> en el destino.
              Papel {papel === "a4" ? "A4" : "carta"} {orientacion}.
            </p>
            {tabla && !excede && tabla.total > 0 ? <BotonImprimir auto={auto} /> : null}
          </div>
        </div>
        {forzadoAFichas ? (
          <p className="mb-4 rounded-lg bg-riesgo-moderado-suave px-3 py-2 text-xs text-heading print:hidden">
            Con {cols.length} columnas en papel la tabla no cabe en hoja {orientacion} (admite{" "}
            {MAX_COLUMNAS_TABLA[orientacion]} sin partir palabras): se muestra en fichas.
          </p>
        ) : null}

        <article className="hoja-registros rounded-2xl border border-hairline bg-white p-4 text-heading sm:p-6 print:rounded-none print:border-0 print:p-0">
          <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-b border-hairline pb-3">
            <div className="flex min-w-0 items-center gap-4">
              <Image
                src={corto}
                alt={empresa.nombre}
                priority
                className="h-10 w-auto max-w-[9rem] object-contain print:h-8"
              />
              <div className="min-w-0">
                <p className="text-sm text-body">{empresa.nombre}</p>
                <h1 className="text-xl font-bold text-heading print:text-base">Registros</h1>
              </div>
            </div>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs text-body sm:max-w-[40rem] print:text-[8pt]">
              <dt className="font-medium text-heading">Filtros</dt>
              <dd>{peticion ? resumenFiltros(peticion.filtros) : "Sin datos"}</dd>
              {tabla ? (
                <>
                  <dt className="font-medium text-heading">Total</dt>
                  <dd className="tabular-nums">
                    {tabla.total.toLocaleString("es-CO")} {tabla.total === 1 ? "registro" : "registros"},{" "}
                    {tabla.columnas.length} {tabla.columnas.length === 1 ? "columna" : "columnas"}
                    {cols.length !== tabla.columnas.length ? ` (${cols.length} en papel, combinadas)` : ""}
                    {`, en ${diseno === "tabla" ? "tabla" : "fichas"}`}
                  </dd>
                  {tabla.total > 0 ? (
                    <>
                      <dt className="font-medium text-heading">Por nivel</dt>
                      <dd className="tabular-nums">
                        <ResumenNiveles niveles={niveles} total={tabla.total} />
                      </dd>
                    </>
                  ) : null}
                </>
              ) : null}
            </dl>
          </header>

          {!peticion || !tabla ? (
            <Aviso>
              La petición no es válida: alguna columna no está permitida. Vuelve a registros y abre de nuevo el panel de
              exportación.
            </Aviso>
          ) : excede ? (
            <Aviso>
              Hay {tabla.total.toLocaleString("es-CO")} registros con estos filtros y se imprimen como mucho{" "}
              {LIMITE_IMPRESION.toLocaleString("es-CO")}. Acota con fechas, nivel o lugar, o descarga el CSV.
            </Aviso>
          ) : !tabla.total ? (
            <Aviso>No hay registros con estos filtros.</Aviso>
          ) : (
            <>
              {diseno === "tabla" ? <Tabla cols={cols} filas={filas} /> : <Fichas cols={cols} filas={filas} />}
              <Glosario cols={cols} filas={filas} />
            </>
          )}

          <footer className="mt-4 space-y-1 border-t border-hairline pt-3 text-[11px] text-body print:mt-3 print:text-[7.5pt]">
            <p>Generado el {generado} (hora de Colombia) desde el portal CAPULMON de ALZAK Group para {empresa.nombre}.</p>
            {conIdentificacion ? (
              <p className="font-medium text-heading">
                Confidencial: incluye datos de salud que identifican a pacientes (datos sensibles, Ley 1581 de 2012).
                Guárdalo en un lugar seguro, no lo compartas fuera de la institución y destruye las copias impresas que
                ya no necesites.
              </p>
            ) : null}
          </footer>
        </article>
      </div>
    </div>
  );
}

/** Estilo común de los margin boxes: letra del sistema, porque las fuentes web no llegan a la caja de margen. */
const CAJA_MARGEN = "font-family: Helvetica, Arial, sans-serif; font-size: 7.5pt; color: #54504f;";

/** Texto como cadena CSS para `content`: comillas y barras escapadas, sin saltos ni `<`. */
function textoCss(s: string) {
  return `"${s.replace(/[\\"]/g, (c) => `\\${c}`).replace(/[\n\r<]/g, " ")}"`;
}

type Fila = Record<string, string>;

/** Chip de nivel: texto y borde de color, legible sin fondos y en blanco y negro (dice el nivel en letra). */
function Chip({ valor, largo = false }: { valor: string; largo?: boolean }) {
  const n = NIVEL_CORTO[valor];
  if (!n) return <>{valor}</>;
  return <span className={`chip chip-${n.tono}`}>{largo ? valor : n.texto}</span>;
}

function ResumenNiveles({ niveles, total }: { niveles: Conteo[]; total: number }) {
  return (
    <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
      {niveles.map((n) => (
        <span key={n.etiqueta} className="whitespace-nowrap">
          <Chip valor={n.etiqueta} largo /> {n.n.toLocaleString("es-CO")} (
          {((n.n / total) * 100).toLocaleString("es-CO", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %)
        </span>
      ))}
    </span>
  );
}

/** Contenido de una celda: valor principal y, debajo y en gris, el detalle. */
function Celda({ col, fila }: { col: ColumnaImpresa; fila: Fila }) {
  if (col.id === "class_risk") return <Chip valor={fila.class_risk ?? ""} />;
  const { principal, detalle } = celdaImpresa(col, fila);
  const envuelve = COLUMNAS_QUE_ENVUELVEN.has(col.id);
  return (
    <>
      <span className={`block ${envuelve ? "" : "nw"}`}>{principal}</span>
      {detalle ? <span className="nw block text-body">{detalle}</span> : null}
    </>
  );
}

function Tabla({ cols, filas }: { cols: ColumnaImpresa[]; filas: Fila[] }) {
  return (
    /*
      En pantalla la tabla se desplaza dentro de su marco (en un celular no
      cabe); al imprimir ocupa el ancho de la hoja, con anchos automáticos:
      como ninguna celda se parte por letras, cada columna toma lo que mide su
      dato y el límite de columnas asegura que la suma cabe.
    */
    <div
      tabIndex={0}
      role="region"
      aria-label="Registros"
      className="mt-3 overflow-x-auto rounded-lg border border-hairline print:overflow-visible print:rounded-none print:border-0"
    >
      <table lang="es" className="tabla-impresa w-full border-collapse text-left text-xs leading-tight">
        <thead>
          <tr>
            <th scope="col" className="border-b-2 border-[var(--t-primario)] px-1.5 py-1 text-right align-bottom font-semibold">
              #
            </th>
            {cols.map((c) => (
              <th
                key={c.id}
                scope="col"
                className="border-b-2 border-[var(--t-primario)] px-1.5 py-1 align-bottom font-semibold text-heading"
              >
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i} className="border-b border-hairline align-top">
              <td className="nw px-1.5 py-1 text-right text-body tabular-nums print:py-[0.7mm]">{i + 1}</td>
              {cols.map((c) => (
                <td key={c.id} className={`px-1.5 py-1 tabular-nums print:py-[0.7mm] col-${c.id}`}>
                  <Celda col={c} fila={fila} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Una ficha por registro: arriba quién, cuándo, dónde y el nivel; debajo el
 * resto de columnas como pares etiqueta/valor en una rejilla. Admite todas las
 * columnas con letra de 8 pt sin partir palabras.
 */
function Fichas({ cols, filas }: { cols: ColumnaImpresa[]; filas: Fila[] }) {
  const de = (id: string) => cols.find((c) => c.id === id);
  const persona = de("persona") ?? de("nombre") ?? de("apellido") ?? de("documento");
  const sub = ["fecha", "edad_sexo", "lugar", "tipo_doc", "documento", "apellido", "registro", "user", "rol"]
    .map(de)
    .filter((c): c is ColumnaImpresa => !!c && c !== persona);
  const pares = cols.filter((c) => !CABECERA_FICHA.has(c.id));
  const nivel = de("class_risk");
  const prob = de("prob");
  return (
    <ol className="fichas mt-3 grid gap-2 text-xs leading-snug print:gap-[2mm] print:leading-tight" aria-label="Registros">
      {filas.map((fila, i) => {
        const p = persona ? celdaImpresa(persona, fila) : null;
        return (
          <li key={i} className="ficha min-w-0 rounded-md border border-hairline px-2 py-1 print:py-[0.8mm]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-hairline pb-0.5">
              <p className="min-w-0">
                <span className="nw mr-1.5 text-body tabular-nums">#{i + 1}</span>
                <strong className="font-semibold">{p ? p.principal : `Registro ${i + 1}`}</strong>
                {p?.detalle ? <span className="nw ml-1.5 text-body tabular-nums">{p.detalle}</span> : null}
              </p>
              <p className="nw flex items-baseline gap-2 tabular-nums">
                {prob ? <span>{celdaImpresa(prob, fila).principal}</span> : null}
                {nivel ? <Chip valor={fila.class_risk ?? ""} largo /> : null}
              </p>
            </div>
            {sub.length ? (
              <p className="mt-0.5 text-body tabular-nums">
                {sub.map((c, j) => {
                  const v = celdaImpresa(c, fila);
                  const texto =
                    c.id === "fecha"
                      ? `${v.principal} ${v.detalle}`
                      : c.id === "registro" || c.id === "user"
                        ? `registró ${[v.principal, v.detalle && `(${v.detalle})`].filter(Boolean).join(" ")}`
                        : [v.principal, v.detalle].filter(Boolean).join(", ");
                  return (
                    <span key={c.id} className={c.id === "lugar" ? "" : "nw"}>
                      {j ? " · " : ""}
                      {texto || "Sin dato"}
                    </span>
                  );
                })}
              </p>
            ) : null}
            {/*
              Los "No" sin más detalle van juntos en una línea: la ficha se
              acorta a la mitad y lo que se lee primero son las respuestas
              positivas, que es lo que interesa del registro. No se pierde
              ningún dato: cada columna sigue nombrada.
            */}
            {pares.length ? (
              <dl className="pares mt-0.5 grid gap-x-3">
                {pares.filter((c) => !esNo(c, fila)).map((c) => {
                  const v = celdaImpresa(c, fila);
                  return (
                    <div key={c.id} className="flex min-w-0 gap-1.5">
                      <dt className="nw text-body">{c.titulo}:</dt>
                      <dd className="min-w-0 font-medium tabular-nums">
                        {c.id === "class_risk" ? <Chip valor={fila.class_risk ?? ""} /> : null}
                        {c.id !== "class_risk" ? [v.principal, v.detalle].filter(Boolean).join(" · ") || "Sin dato" : null}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : null}
            {pares.some((c) => esNo(c, fila)) ? (
              <p className="mt-0.5 text-body">
                <span className="nw">Respondió No a:</span>{" "}
                <span className="font-medium text-heading">
                  {pares
                    .filter((c) => esNo(c, fila))
                    .map((c) => c.titulo)
                    .join(", ")}
                </span>
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Respuesta "No" sin detalle (años, edad de inicio): se agrupa en la ficha. */
function esNo(c: ColumnaImpresa, fila: Fila) {
  const v = celdaImpresa(c, fila);
  return v.principal === "No" && !v.detalle;
}

/**
 * Glosario al final: qué es cada título corto y cada abreviatura, sólo de
 * las columnas que se imprimieron. Los tipos de documento se listan sólo si
 * aparecen en los datos.
 */
function Glosario({ cols, filas }: { cols: ColumnaImpresa[]; filas: Fila[] }) {
  const ids = new Set(cols.flatMap((c) => [c.id, ...c.claves]));
  const abreviaturas: [string, string][] = [["#", "Número de fila en este documento, para referirse a un registro."]];
  if (ids.has("tipo_doc")) {
    const usados = new Set(filas.map((f) => f.tipo_doc).filter(Boolean));
    for (const [largo, corto] of Object.entries(ABREV_DOC)) if (usados.has(largo)) abreviaturas.push([corto, largo]);
  }
  if (ids.has("sexo")) abreviaturas.push(["H / M", "Hombre / Mujer"]);
  if (ids.has("class_risk")) abreviaturas.push(["Alto / Mod. / Bajo", "Riesgo alto / moderado / bajo"]);
  if (cols.some((c) => c.claves.some((k) => k.endsWith("_year")))) abreviaturas.push(["a.", "años"]);
  return (
    <section className="glosario mt-4 border-t border-hairline pt-2 text-xs text-body">
      <h2 className="text-sm font-semibold text-heading print:text-[9pt]">Glosario de columnas</h2>
      <dl className="glosario-lista mt-1 sm:columns-2 lg:columns-3">
        {cols.map((c) => (
          <div key={c.id} className="glosario-item mb-0.5">
            <dt className="inline font-semibold text-heading">{c.titulo}: </dt>
            <dd className="inline">{c.descripcion}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-2 text-xs font-semibold text-heading print:text-[8pt]">Abreviaturas</h3>
      <dl className="glosario-lista mt-1 sm:columns-2 lg:columns-3">
        {abreviaturas.map(([a, s]) => (
          <div key={a} className="glosario-item mb-0.5">
            <dt className="inline font-semibold text-heading">{a}: </dt>
            <dd className="inline">{s}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-6 rounded-xl border border-dashed border-hairline px-4 py-10 text-center text-sm text-body">
      {children}
    </p>
  );
}

function primero(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

/** "1 de junio de 2026" a partir de AAAA-MM-DD, sin desfases de zona horaria. */
function fechaLarga(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("es-CO", { timeZone: "UTC", dateStyle: "long" });
}

/** Filtros aplicados en una frase, para que la hoja impresa diga qué contiene. */
function resumenFiltros(f: Filtros) {
  const partes: string[] = [];
  if (f.desde && f.hasta) partes.push(`del ${fechaLarga(f.desde)} al ${fechaLarga(f.hasta)}, ambos incluidos`);
  else if (f.desde) partes.push(`desde el ${fechaLarga(f.desde)}, incluido`);
  else if (f.hasta) partes.push(`hasta el ${fechaLarga(f.hasta)}, incluido`);
  if (f.nivel) partes.push(f.nivel.toLocaleLowerCase("es-CO"));
  if (f.municipio) partes.push(`${nombreLugar(f.municipio)} (${nombreLugar(f.departamento ?? "")})`);
  else if (f.departamento) partes.push(nombreLugar(f.departamento));
  if (!partes.length) return "Todos los registros";
  const texto = partes.join(", ");
  return texto.charAt(0).toLocaleUpperCase("es-CO") + texto.slice(1);
}
