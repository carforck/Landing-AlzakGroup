import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { ChevronRight, Database, Layers } from "lucide-react";
import type { ReactNode } from "react";
import type { AlmacenamientoCentro, ResumenCentro } from "../../lib/capulmon-db";
import { formatoBytes } from "../../lib/capulmon-db";
import { DIAS_SIN_REPORTAR, fechaCorta } from "./fechas";
import { Sparkline, type PuntoMes } from "./Sparkline";

/**
 * Tarjetas de la sección Centros del Inicio.
 *
 * Todas comparten la misma anatomía (marca y estado, cifra con tendencia,
 * reparto de riesgo, pie con la base) para que se comparen de un vistazo: el
 * ojo salta de una a otra buscando lo mismo en el mismo sitio. La tarjeta de
 * "Toda la plataforma" usa esas mismas piezas con los totales.
 */

/** Riesgo en semáforo: el código de color que el equipo ya lee en el tablero de Shiny. */
const NIVELES = [
  { clave: "alto", etiqueta: "Alto", fondo: "bg-riesgo-alto" },
  { clave: "moderado", etiqueta: "Moderado", fondo: "bg-riesgo-moderado" },
  { clave: "bajo", etiqueta: "Bajo", fondo: "bg-riesgo-bajo" },
] as const;

/** El acento del panel (menta 700) en hexadecimal: los atributos de SVG no leen variables CSS. */
const ACENTO = "#2a7085";

const numero = (n: number) => n.toLocaleString("es-CO");

export type DatosTarjetaCentro = {
  nombre: string;
  /** Ficha de la empresa; null con la lista de respaldo (sin base central no hay a dónde ir). */
  href: string | null;
  /** Logo corto de config.ts; null si la empresa se creó en el panel y aún no tiene marca en código. */
  logo: StaticImageData | null;
  /** Color primario de la empresa: inicial de respaldo y trazo de la tendencia. */
  color: string;
  resumen: ResumenCentro | null;
  almacen: AlmacenamientoCentro | null;
  dias: number | null;
  /** Encuestas de los últimos seis meses, el último es el mes en curso. */
  meses: PuntoMes[];
};

/*
 * Sombra al pasar el puntero: un poco más de profundidad, como una ventana que
 * se adelanta en macOS. El movimiento se anula con prefers-reduced-motion.
 */
const interactiva =
  "transition-[box-shadow,transform] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 hover:shadow-[0_0_0_0.5px_rgba(0,0,0,0.08),0_10px_28px_-10px_rgba(0,0,0,0.22)] active:scale-[0.99] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100";

/*
 * Enlace "estirado": el nombre es el único <a> y su ::after cubre la tarjeta,
 * así toda la superficie es clicable sin meter el gráfico, la barra y el pie
 * dentro del enlace (un lector de pantalla oiría todo eso como nombre del
 * enlace). El anillo de foco se dibuja en el ::after para rodear la tarjeta.
 */
const enlaceEstirado =
  "outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:shadow-[0_0_0_3.5px_color-mix(in_srgb,var(--mac-acento)_45%,transparent)]";

/** Logo en una placa blanca; sin logo, la inicial sobre el color de la empresa. */
function Marca({ logo, nombre, color }: { logo: StaticImageData | null; nombre: string; color: string }) {
  if (logo) {
    // Ancho según la proporción del logo. Los casi cuadrados (Biotórax, Medisinú) llenan más alto de la placa: a 20 px quedarían como un sello diminuto al lado de los apaisados.
    const apaisado = logo.width / logo.height >= 2.5;
    const alto = apaisado ? 20 : 24;
    const ancho = Math.round((logo.width / logo.height) * alto);
    return (
      <span className="flex h-7 w-fit max-w-[9rem] shrink-0 items-center rounded-md bg-white px-1 ring-1 ring-black/[0.08]">
        {/* alt vacío: el nombre va escrito al lado y se leería dos veces. */}
        <Image src={logo} alt="" width={ancho} height={alto} style={{ width: "auto" }} className={`${apaisado ? "h-5" : "h-6"} max-w-full object-contain`} />
      </span>
    );
  }
  return (
    <span
      className="flex size-7 shrink-0 items-center justify-center rounded-md text-[13px] font-semibold text-white"
      style={{ background: color }}
      aria-hidden
    >
      {nombre.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Frescura del último registro en semáforo: verde hasta una semana, ámbar hasta un mes, rojo después. */
function Estado({ resumen, dias }: { resumen: ResumenCentro | null; dias: number | null }) {
  let punto = "bg-[#8e8e93]";
  let tono = "text-ink-soft";
  let texto = "Sin registros";
  if (!resumen) {
    punto = "bg-riesgo-alto";
    tono = "text-[#a0281c]";
    texto = "Sin respuesta";
  } else if (dias !== null) {
    const cuando = dias === 0 ? "hoy" : dias === 1 ? "ayer" : `hace ${dias} días`;
    if (dias <= 7) {
      punto = "bg-riesgo-bajo";
      tono = "text-[#1e6b3e]";
      texto = `Activo, ${cuando}`;
    } else if (dias <= DIAS_SIN_REPORTAR) {
      punto = "bg-[#d08a2c]";
      tono = "text-[#8a4a12]";
      texto = `Último registro ${cuando}`;
    } else {
      punto = "bg-riesgo-alto";
      tono = "text-[#a0281c]";
      texto = `Sin registros ${cuando}`;
    }
  }
  return (
    <p
      className={`flex min-w-0 items-start justify-end gap-1.5 text-right text-[11.5px] leading-4 font-medium ${tono}`}
      title={resumen?.ultimoRegistro ? `Último registro: ${fechaCorta(resumen.ultimoRegistro)}` : undefined}
    >
      <span className={`mt-[5px] size-1.5 shrink-0 rounded-full ${punto}`} aria-hidden />
      <span>
        {texto}
        {resumen?.ultimoRegistro ? <span className="sr-only"> (último registro el {fechaCorta(resumen.ultimoRegistro)})</span> : null}
      </span>
    </p>
  );
}

/** Cifra principal con su tendencia de seis meses al lado. */
function Cifra({ total, meses, color, id, nombre }: { total: number; meses: PuntoMes[]; color: string; id: string; nombre: string }) {
  const esteMes = meses.length ? meses[meses.length - 1].valor : 0;
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="flex items-baseline gap-1.5">
          <span className="text-[28px] leading-none font-semibold tracking-tight text-heading tabular-nums">{numero(total)}</span>
          <span className="text-[12px] text-ink-soft">{total === 1 ? "encuesta" : "encuestas"}</span>
        </p>
        <p className="mt-1.5 text-[11.5px] text-ink-soft">
          {esteMes ? (
            <>
              <span className="font-semibold text-heading tabular-nums">+{numero(esteMes)}</span> este mes
            </>
          ) : (
            "Sin registros este mes"
          )}
        </p>
      </div>
      <Sparkline id={id} puntos={meses} color={color} descripcion={`Registros por mes en ${nombre}, últimos seis meses`} />
    </div>
  );
}

/** Reparto de riesgo: barra apilada fina y las tres cifras con su porcentaje. */
function Riesgo({ nivel, total, nombre }: { nivel: { alto: number; moderado: number; bajo: number }; total: number; nombre: string }) {
  if (!total) return <p className="text-[12px] text-ink-soft">Aún sin encuestas con riesgo calculado.</p>;
  const pct = (n: number) => `${Math.round((n / total) * 100)} %`;
  return (
    <div>
      {/*
        Segmentos con flex-grow proporcional y un hueco de 2 px: se lee cada
        tramo por separado aunque los colores sean vecinos. min-w evita que un
        nivel con pocas encuestas desaparezca de la barra.
      */}
      <div
        className="flex h-1.5 gap-0.5"
        role="img"
        aria-label={`Reparto de riesgo en ${nombre}: ${NIVELES.map((n) => `${n.etiqueta.toLowerCase()} ${numero(nivel[n.clave])} (${pct(nivel[n.clave])})`).join(", ")}`}
      >
        {NIVELES.map((n) =>
          nivel[n.clave] ? (
            <span key={n.clave} className={`min-w-1 rounded-full ${n.fondo}`} style={{ flexGrow: nivel[n.clave], flexBasis: 0 }} />
          ) : null,
        )}
      </div>
      <dl className="mt-2.5 grid grid-cols-3 gap-2" aria-hidden>
        {NIVELES.map((n) => (
          <div key={n.clave} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[11px] text-ink-soft">
              <span className={`size-1.5 shrink-0 rounded-full ${n.fondo}`} />
              {n.etiqueta}
            </dt>
            <dd className="mt-0.5 truncate text-[13px] font-semibold text-heading tabular-nums">
              {numero(nivel[n.clave])} <span className="text-[11px] font-normal text-ink-soft">{pct(nivel[n.clave])}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Pie común: peso de la base a la izquierda, a dónde lleva la tarjeta a la derecha. */
function Pie({ base, nota, accion }: { base: string; nota?: ReactNode; accion: string | null }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--mac-separador)] pt-3 text-[11.5px] text-ink-soft">
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
          <Database className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
          {base}
        </span>
        {nota}
      </p>
      {accion ? (
        <span className="flex shrink-0 items-center gap-0.5 font-medium text-[var(--mac-acento)]" aria-hidden>
          {accion}
          <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" strokeWidth={2.25} />
        </span>
      ) : null}
    </div>
  );
}

export function TarjetaCentro({ datos, id }: { datos: DatosTarjetaCentro; id: string }) {
  const { resumen: c, almacen: a } = datos;
  const sinRiesgo = c && a && a.registros !== null && a.registros > c.total ? a.registros - c.total : 0;
  const base =
    a && !a.error ? `${formatoBytes(a.bytes)} · ${numero(a.tablas)} ${a.tablas === 1 ? "tabla" : "tablas"}` : "Sin datos de la base";

  return (
    <article
      className={`mac-grupo group relative flex h-full flex-col p-4 ${datos.href ? interactiva : ""}`}
      aria-label={`Centro ${datos.nombre}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Marca logo={datos.logo} nombre={datos.nombre} color={datos.color} />
          <h3 className="mt-2 truncate text-[13px] font-semibold text-heading">
            {datos.href ? (
              <Link href={datos.href} className={enlaceEstirado}>
                {datos.nombre}
              </Link>
            ) : (
              datos.nombre
            )}
          </h3>
        </div>
        <Estado resumen={c} dias={datos.dias} />
      </div>

      <div className="mt-4 flex flex-1 flex-col gap-4">
        {c ? (
          <>
            <Cifra total={c.total} meses={datos.meses} color={datos.color} id={id} nombre={datos.nombre} />
            <Riesgo nivel={c} total={c.total} nombre={datos.nombre} />
          </>
        ) : (
          // Centro caído: misma estructura con "Sin datos", para que la rejilla no salte cuando vuelva.
          <>
            <div>
              <p className="text-[28px] leading-none font-semibold tracking-tight text-ink-soft/70">Sin datos</p>
              <p className="mt-1.5 text-[11.5px] text-ink-soft">La base no respondió. Las cifras vuelven cuando conecte.</p>
            </div>
            <div>
              <div className="h-1.5 rounded-full bg-black/[0.05]" aria-hidden />
              <p className="mt-2.5 text-[11.5px] text-ink-soft">Reparto de riesgo: sin datos</p>
            </div>
          </>
        )}
      </div>

      <Pie
        base={base}
        accion={datos.href ? "Ver ficha" : null}
        nota={
          // Las encuestas cuentan solo filas con riesgo; si la tabla tiene más, se dice cuántas faltan para que las cifras cuadren.
          sinRiesgo ? (
            <span className="whitespace-nowrap text-[#8a4a12]">
              {numero(sinRiesgo)} sin riesgo calculado
            </span>
          ) : null
        }
      />
    </article>
  );
}

/**
 * La suma de todos los centros, con la misma anatomía que una tarjeta de
 * centro. Cubre el hueco que dejaría la última fila de la rejilla (ver el
 * cálculo de columnas en la página) y aporta lo que no está en las cifras de
 * arriba: la tendencia conjunta y el reparto de riesgo de toda la plataforma.
 */
export function TarjetaPlataforma({
  centros,
  caidos,
  total,
  nivel,
  meses,
  bytes,
  tablas,
  className = "",
}: {
  centros: number;
  caidos: number;
  total: number;
  nivel: { alto: number; moderado: number; bajo: number };
  meses: PuntoMes[];
  bytes: number | null;
  tablas: number | null;
  className?: string;
}) {
  const nombre = "Toda la plataforma";
  return (
    // @container: cuando ocupa varias columnas pasa a dos bloques lado a lado en vez de estirarse vacía.
    <article className={`mac-grupo group @container relative flex h-full flex-col p-4 ${interactiva} ${className}`} aria-label={nombre}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex size-7 items-center justify-center rounded-md bg-[var(--mac-acento)] text-white" aria-hidden>
            <Layers className="size-4" strokeWidth={2} />
          </span>
          <h3 className="mt-2 truncate text-[13px] font-semibold text-heading">
            <Link href="/admin/centros" className={enlaceEstirado}>
              {nombre}
            </Link>
          </h3>
        </div>
        <p className="text-right text-[11.5px] leading-4 font-medium text-ink-soft">
          {centros} {centros === 1 ? "centro" : "centros"}
          {caidos ? <span className="text-[#a0281c]">, {caidos} sin respuesta</span> : null}
        </p>
      </div>

      <div className="mt-4 grid flex-1 content-start gap-4 @xl:grid-cols-2 @xl:items-end @xl:gap-8">
        <Cifra total={total} meses={meses} color={ACENTO} id="spark-plataforma" nombre="toda la plataforma" />
        <Riesgo nivel={nivel} total={total} nombre="toda la plataforma" />
      </div>

      <Pie
        base={bytes !== null ? `${formatoBytes(bytes)} · ${numero(tablas ?? 0)} tablas` : "Sin datos de almacenamiento"}
        accion="Ver tabla"
      />
    </article>
  );
}
