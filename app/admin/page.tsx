import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Database,
  HardDrive,
  KeyRound,
  Plus,
  ServerCrash,
  UserPlus,
  UserX,
  Users,
  type LucideIcon,
} from "lucide-react";
import { ErrorConsulta, SinConexion } from "../../src/components/admin/Avisos";
import { EvolucionCentros, type SerieCentro } from "../../src/components/admin/EvolucionCentros";
import { botonPrimario, botonSecundario, tarjeta } from "../../src/components/admin/estilos";
import { DIAS_SIN_REPORTAR, diasDesde, fechaCorta, textoAntiguedad, tonoAntiguedad } from "../../src/components/admin/fechas";
import { fechaHora } from "../../src/components/admin/HistorialCambios";
import { ListaPlegable } from "../../src/components/admin/ListaPlegable";
import { claveCentro, coloresCentros } from "../../src/components/admin/paletaCentros";
import type { PuntoMes } from "../../src/components/admin/Sparkline";
import { TablaTotalesCentros, type FilaTotales } from "../../src/components/admin/TablaTotalesCentros";
import { TarjetaCentro, TarjetaPlataforma, type DatosTarjetaCentro } from "../../src/components/admin/TarjetaCentro";
import {
  centrosSeguimiento,
  faltaConfiguracion,
  formatoBytes,
  metricasDeDias,
  obtenerAlmacenamiento,
  obtenerReporte,
  type Almacenamiento,
  type AlmacenamientoCentro,
  type CentroInfo,
  type Reporte,
  type ReporteCentro,
} from "../../src/lib/capulmon-db";
import {
  faltaConfiguracionCentral,
  listarAuditoria,
  listarEmpresas,
  resumenGestion,
  type EventoAuditoria,
  type ResumenGestion,
} from "../../src/lib/portal-central";
import { empresaPorSlug } from "../../src/tenants/config";

export const metadata: Metadata = {
  title: "Inicio · Administración",
  // Nunca en buscadores: aquí se ve el reparto real por institución.
  robots: { index: false, follow: false, nocache: true },
};

/** Se lee en cada visita: un inicio con cifras viejas engaña más de lo que ayuda. */
export const dynamic = "force-dynamic";

/** Cuántos avisos se ven sin desplegar: más alargaría la sección de gestión sin aportar. */
const AVISOS_VISIBLES = 4;

/** Gris neutro para centros sin color en la base central (lista de respaldo). */
const COLOR_NEUTRO = "#8e8e93";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

type Pendiente = { icono: LucideIcon; tono: string; texto: ReactNode; href: string };

/** Lo que pinta cada tarjeta de centro; un centro caído llega sin resumen. */
type FichaCentro = {
  nombre: string;
  empresaId: number | null;
  slug: string | null;
  resumen: ReporteCentro | null;
  almacen: AlmacenamientoCentro | null;
  dias: number | null;
  atencion: boolean;
};

function mensaje(e: unknown) {
  return e instanceof Error ? e.message : "Error desconocido";
}

const numero = (n: number) => n.toLocaleString("es-CO");

/** "AAAA-MM-DD…" a "dd/mm/aaaa", cortando el texto: sin pasar por Date no hay huso que corra el día. */
function fechaNumerica(v: string | null) {
  if (!v) return null;
  const [a, m, d] = v.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** "AAAA-MM-DD" a "11 nov 2026". */
function fechaTexto(v: string) {
  const [a, m, d] = v.split("-").map(Number);
  return `${d} ${MESES[m - 1]} ${a}`;
}

export default async function InicioPage() {
  const faltanCentral = faltaConfiguracionCentral();
  const faltanDatos = faltaConfiguracion();

  // Gestión (base central) y seguimiento (bases de los clientes) se consultan
  // a la vez y fallan por separado: si una no responde, la otra se ve igual.
  // El almacenamiento va aparte dentro del seguimiento por la misma razón: un
  // fallo del catálogo de MySQL no debe esconder el reporte.
  //
  // El reporte hace UNA consulta por centro (obtenerReporte) y de ella salen
  // las cifras, la franja, la gráfica, la tabla y las tarjetas de gestión.
  // Antes eran tres (resumen, métricas y serie) sobre las mismas tablas.
  const [gestion, seguimiento, colores] = await Promise.all([
    faltanCentral.length
      ? null
      : Promise.all([resumenGestion(), listarAuditoria({ limite: 6 })]).then(
          ([r, a]) => ({ resumen: r, actividad: a, error: null as string | null }),
          (e) => ({ resumen: null as ResumenGestion | null, actividad: [] as EventoAuditoria[], error: mensaje(e) }),
        ),
    faltanDatos.length
      ? null
      : centrosSeguimiento()
          .then((lista) =>
            Promise.all([
              obtenerReporte(lista),
              obtenerAlmacenamiento(lista).then(
                (a) => ({ datos: a, error: null as string | null }),
                (e) => ({ datos: null as Almacenamiento | null, error: mensaje(e) }),
              ),
              Promise.resolve(lista),
            ] as const),
          )
          .then(
            ([reporte, almacen, lista]) => ({ reporte, almacen, lista, error: null as string | null }),
            (e) => ({
              reporte: null as Reporte | null,
              almacen: null as { datos: Almacenamiento | null; error: string | null } | null,
              lista: [] as CentroInfo[],
              error: mensaje(e),
            }),
          ),
    // El color de marca de cada empresa solo se usa en las tarjetas de
    // gestión: si la base central falla, se pintan en gris y nada más cambia.
    faltanCentral.length
      ? new Map<number, string>()
      : listarEmpresas().then(
          (lista) => new Map(lista.map((e) => [e.id, e.color_primario])),
          () => new Map<number, string>(),
        ),
  ]);

  const reporte = seguimiento?.reporte ?? null;
  const almacen = seguimiento?.almacen?.datos ?? null;

  // ── Reporte de seguimiento ────────────────────────────────────────────
  // Color categórico por centro, fijado por slug (ver paletaCentros.ts).
  const lista = seguimiento?.lista ?? [];
  const claveDe = new Map(lista.map((c) => [c.nombre, claveCentro(c.slug, c.nombre)]));
  const paleta = coloresCentros(lista.map((c) => claveCentro(c.slug, c.nombre)));
  const colorDe = (nombre: string) => paleta.get(claveDe.get(nombre) ?? "") ?? COLOR_NEUTRO;
  const porCentro = new Map((reporte?.centros ?? []).map((c) => [c.centro, c]));

  // Orden alfabético, el del tablero de Shiny: cada centro queda siempre en el
  // mismo sitio y el ojo lo encuentra sin leer. La urgencia ya la marcan la
  // insignia de antigüedad y "Requiere atención" en la sección de gestión.
  const alfabetico = [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));

  const registrosTotal = (reporte?.centros ?? []).reduce((s, c) => s + c.registros, 0);
  const sinRiesgoTotal = (reporte?.centros ?? []).reduce((s, c) => s + c.sinRiesgo, 0);
  const sinFechaTotal = (reporte?.centros ?? []).reduce((s, c) => s + c.sinFecha, 0);
  const porDia = new Map<string, number>();
  for (const c of reporte?.centros ?? []) for (const [d, n] of c.dias) porDia.set(d, (porDia.get(d) ?? 0) + n);
  const metricas = reporte ? metricasDeDias(porDia) : null;

  const hoyClave = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

  const series: SerieCentro[] = alfabetico
    .filter((c) => porCentro.has(c.nombre))
    .map((c) => ({ clave: claveDe.get(c.nombre)!, nombre: c.nombre, color: colorDe(c.nombre), dias: porCentro.get(c.nombre)!.dias }));

  const filasTabla: FilaTotales[] = alfabetico.map((c) => {
    const r = porCentro.get(c.nombre);
    return {
      clave: claveDe.get(c.nombre)!,
      nombre: c.nombre,
      color: colorDe(c.nombre),
      href: c.empresaId ? `/admin/empresas/${c.empresaId}` : null,
      registros: r ? r.registros : null,
      alto: r?.alto ?? 0,
      moderado: r?.moderado ?? 0,
      bajo: r?.bajo ?? 0,
      ultimo: fechaNumerica(r?.ultimaFila ?? null),
    };
  });

  const cifras: { etiqueta: string; valor: ReactNode; pie: ReactNode; icono: LucideIcon; titulo?: string }[] = [];
  if (reporte && metricas) {
    const caidos = reporte.caidos.length;
    cifras.push(
      {
        etiqueta: "Total de registros",
        valor: numero(registrosTotal),
        icono: Database,
        titulo: sinRiesgoTotal
          ? `Todas las filas de los ${reporte.centros.length} centros. ${numero(sinRiesgoTotal)} no tienen riesgo calculado, por eso las tarjetas de gestión (que cuentan encuestas con riesgo) suman ${numero(registrosTotal - sinRiesgoTotal)}.`
          : undefined,
        pie: (
          <>
            en {reporte.centros.length} {reporte.centros.length === 1 ? "centro" : "centros"}
            {sinRiesgoTotal ? `, incluye ${numero(sinRiesgoTotal)} sin riesgo calculado` : ""}
            {caidos ? <span className="text-[#a0281c]">, {caidos} sin respuesta</span> : null}
          </>
        ),
      },
      {
        etiqueta: "Últimos 7 días",
        valor: (
          <>
            {numero(metricas.ultimos7)} <span className="text-[15px] font-medium text-ink-soft">{metricas.ultimos7 === 1 ? "registro" : "registros"}</span>
          </>
        ),
        icono: CalendarDays,
        titulo: "Ventana de 7 días que termina en el último día con registros, como en el tablero de Shiny.",
        pie: metricas.ultimoDia ? `hasta el ${fechaTexto(metricas.ultimoDia)}, último día con datos` : "sin registros con fecha",
      },
      {
        etiqueta: "Promedio diario",
        valor: (
          <>
            {metricas.promedioDiario.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}{" "}
            <span className="text-[15px] font-medium text-ink-soft">/ día</span>
          </>
        ),
        icono: Activity,
        titulo: "Media sobre los días que tuvieron registros, no sobre el calendario: los días sin actividad no hunden la cifra.",
        pie: `sobre ${numero(metricas.diasConRegistro)} días con registros${sinFechaTotal ? `, ${numero(sinFechaTotal)} sin fecha legible` : ""}`,
      },
    );
  }

  // ── Lo que requiere atención ──────────────────────────────────────────
  const pendientes: Pendiente[] = [];
  if (reporte) {
    for (const c of reporte.caidos) {
      pendientes.push({
        icono: ServerCrash,
        tono: "text-[#a0281c]",
        texto: (
          <>
            La base de <strong>{c}</strong> no respondió
          </>
        ),
        href: "/admin/centros",
      });
    }
    for (const c of [...reporte.centros].sort((a, b) => b.total - a.total)) {
      const dias = diasDesde(c.ultimoRegistro);
      if (dias !== null && dias > DIAS_SIN_REPORTAR) {
        pendientes.push({
          icono: Clock,
          tono: "text-[#a85d18]",
          texto: (
            <>
              <strong>{c.centro}</strong> lleva {dias} días sin registrar encuestas
            </>
          ),
          href: c.empresaId ? `/admin/empresas/${c.empresaId}` : "/admin/centros",
        });
      }
    }
  }
  const r = gestion?.resumen;
  if (r) {
    for (const u of r.sinEmpresa) {
      pendientes.push({
        icono: UserX,
        tono: "text-[#a0281c]",
        texto: (
          <>
            <strong>{u.nombre}</strong> no tiene empresa asignada y no verá nada al ingresar
          </>
        ),
        href: `/admin/usuarios/${u.id}`,
      });
    }
    for (const e of r.empresasSinUsuarios) {
      pendientes.push({
        icono: Building2,
        tono: "text-[#a85d18]",
        texto: (
          <>
            <strong>{e.nombre}</strong> aún no tiene personas con acceso
          </>
        ),
        href: `/admin/empresas/${e.id}?vista=usuarios`,
      });
    }
    if (r.clavesTemporales > 0) {
      pendientes.push({
        icono: KeyRound,
        tono: "text-ink-soft",
        texto: (
          <>
            {r.clavesTemporales === 1 ? "1 persona no ha" : `${r.clavesTemporales} personas no han`} cambiado su clave
            temporal
          </>
        ),
        href: "/admin/usuarios",
      });
    }
  }

  // ── Cifras de gestión ─────────────────────────────────────────────────
  // Solo lo que no está ya en el reporte de arriba: empresas, personas y disco.
  const tiles: { etiqueta: string; valor: string; pie: string; icono: LucideIcon; href?: string }[] = [];
  if (r) {
    tiles.push(
      { etiqueta: "Empresas activas", valor: String(r.empresasActivas), pie: "con portal CAPULMON", icono: Building2, href: "/admin/empresas" },
      { etiqueta: "Personas", valor: String(r.usuariosActivos), pie: "con acceso activo", icono: Users, href: "/admin/usuarios" },
    );
  }
  if (almacen) {
    const conDatos = almacen.centros.filter((c) => !c.error).length;
    tiles.push({
      etiqueta: "Almacenamiento",
      valor: formatoBytes(almacen.totalBytes),
      pie: `en ${conDatos} ${conDatos === 1 ? "base" : "bases"} de centros`,
      icono: HardDrive,
    });
  }

  // ── Fichas de centro ──────────────────────────────────────────────────
  // Orden: primero lo que pide acción (base caída, más de un mes callado),
  // luego por volumen de encuestas, que es lo que más se consulta. Así el
  // problema se ve sin buscarlo y el resto queda en un orden estable.
  const almacenPorNombre = new Map((almacen?.centros ?? []).map((c) => [c.centro, c]));
  const fichas: FichaCentro[] = [];
  if (reporte) {
    for (const c of reporte.centros) {
      const dias = diasDesde(c.ultimoRegistro);
      fichas.push({
        nombre: c.centro,
        empresaId: c.empresaId,
        slug: c.slug,
        resumen: c,
        almacen: almacenPorNombre.get(c.centro) ?? null,
        dias,
        atencion: dias !== null && dias > DIAS_SIN_REPORTAR,
      });
    }
    for (const nombre of reporte.caidos) {
      const a = almacenPorNombre.get(nombre) ?? null;
      const info = lista.find((c) => c.nombre === nombre);
      fichas.push({
        nombre,
        empresaId: a?.empresaId ?? info?.empresaId ?? null,
        slug: info?.slug ?? null,
        resumen: null,
        almacen: a,
        dias: null,
        atencion: true,
      });
    }
  }
  fichas.sort((a, b) => {
    if (a.atencion !== b.atencion) return a.atencion ? -1 : 1;
    if (!a.resumen !== !b.resumen) return a.resumen ? 1 : -1;
    return (b.resumen?.total ?? 0) - (a.resumen?.total ?? 0);
  });

  // Tendencia de las tarjetas: los seis meses que terminan en el mes en curso
  // (no en el último con datos), para que un centro callado se vea caer a
  // cero. Sale de la misma serie diaria del reporte, sin otra consulta.
  const mesesTendencia = ultimosMeses(6);
  const porMes = new Map<string, number>();
  for (const c of reporte?.centros ?? []) {
    for (const [d, n] of c.dias) {
      for (const k of [`${c.centro}|${d.slice(0, 7)}`, `|${d.slice(0, 7)}`]) porMes.set(k, (porMes.get(k) ?? 0) + n);
    }
  }
  const tendencia = (centro: string | null): PuntoMes[] =>
    mesesTendencia.map(({ clave, etiqueta }) => ({ etiqueta, valor: porMes.get(`${centro ?? ""}|${clave}`) ?? 0 }));

  const tarjetas = fichas.map((f): DatosTarjetaCentro => {
    const marca = f.slug ? empresaPorSlug(f.slug) : null;
    return {
      nombre: f.nombre,
      href: f.empresaId ? `/admin/empresas/${f.empresaId}` : null,
      // Sin "EPS": la placa es pequeña y el nombre completo va escrito al lado.
      logo: marca ? (marca.logoCorto ?? marca.logo) : null,
      color: (f.empresaId && colores.get(f.empresaId)) || marca?.color.primario || COLOR_NEUTRO,
      resumen: f.resumen,
      almacen: f.almacen,
      dias: f.dias,
      meses: tendencia(f.nombre),
    };
  });

  /*
   * La tarjeta de la plataforma rellena la última fila. Con N centros, en 2
   * columnas ocupa 1 si N es impar (completa la fila) o 2 si es par (fila
   * propia); en 3 columnas ocupa lo que falte hasta 3. Así ninguna anchura
   * deja un hueco, sea cual sea el número de centros. Clases literales para
   * que Tailwind las encuentre al compilar.
   */
  const spanPlataforma = `${fichas.length % 2 ? "sm:col-span-1" : "sm:col-span-2"} ${
    ["xl:col-span-3", "xl:col-span-2", "xl:col-span-1"][fichas.length % 3]
  }`;

  const hoy = new Date().toLocaleDateString("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Bogota",
  });

  const filasPendientes = pendientes.map((p, i) => (
    <li key={i}>
      <Link
        href={p.href}
        className="group flex items-center gap-3 px-4 py-2.5 text-[13px] text-heading transition-colors hover:bg-[var(--mac-hover)] sm:px-5"
      >
        <p.icono className={`size-4 shrink-0 ${p.tono}`} strokeWidth={2} aria-hidden />
        <span className="min-w-0 flex-1">{p.texto}</span>
        <ChevronRight className="size-4 shrink-0 text-ink-soft/50 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  ));

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-6xl">
        {/* Cabecera: el reporte es lo primero que se ve; las altas, discretas a la derecha. */}
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="display">Reporte de seguimiento</h1>
            <p className="mt-1 text-[13px] text-ink-soft">
              Registros de la aplicación de cáncer de pulmón en todos los centros
              <span aria-hidden> · </span>
              <span className="inline-block first-letter:uppercase">{hoy}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/empresas/nueva" className={`${botonPrimario} h-7 px-2.5 text-[12px]`}>
              <Plus className="size-3.5" strokeWidth={2.25} aria-hidden />
              Nueva empresa
            </Link>
            <Link href="/admin/usuarios/nuevo" className={`${botonSecundario} h-7 px-2.5 text-[12px]`}>
              <UserPlus className="size-3.5" strokeWidth={2} aria-hidden />
              Nuevo usuario
            </Link>
          </div>
        </header>

        {faltanDatos.length ? (
          <div className="mt-6">
            <SinConexion faltan={faltanDatos} />
          </div>
        ) : seguimiento?.error ? (
          <div className="mt-6">
            <ErrorConsulta mensaje={seguimiento.error} />
          </div>
        ) : null}

        {/*
          Tres cifras del tablero de Shiny, con sus mismas definiciones. En
          móvil el total ocupa la fila y las otras dos van lado a lado, sin
          icono: tres tarjetas apiladas empujaban la franja fuera de la
          primera pantalla.
        */}
        {cifras.length ? (
          <section aria-label="Cifras del reporte" className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {cifras.map((t, i) => (
              <div
                key={t.etiqueta}
                className={`${tarjeta} flex min-w-0 items-start gap-3.5 p-3.5 sm:p-4 ${i === 0 ? "col-span-2 sm:col-span-1" : ""}`}
                title={t.titulo}
              >
                <span className="hidden size-10 shrink-0 items-center sm:flex justify-center rounded-full bg-[color-mix(in_srgb,var(--mac-acento)_11%,transparent)] text-[var(--mac-acento)]">
                  <t.icono className="size-5" strokeWidth={2} aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-ink-soft">{t.etiqueta}</p>
                  <p className="mt-1 text-[24px] leading-none font-semibold tracking-tight text-heading tabular-nums sm:text-[28px]">{t.valor}</p>
                  <p className="mt-1.5 text-[11.5px] leading-snug text-ink-soft">{t.pie}</p>
                </div>
              </div>
            ))}
          </section>
        ) : null}

        {/* Último registro por centro: frescura y reparto de riesgo de un vistazo. */}
        {lista.length && reporte ? (
          <section className={`${tarjeta} mt-3 min-w-0 overflow-hidden`} aria-labelledby="ultimo-registro">
            <h2
              id="ultimo-registro"
              className="flex items-center gap-2 border-b border-[var(--mac-separador)] px-4 py-2.5 text-[13px] font-semibold text-heading"
            >
              <Clock className="size-4 text-[var(--mac-acento)]" strokeWidth={2} aria-hidden />
              Último registro por centro
            </h2>
            {/*
              Una fila con desplazamiento interno y ajuste por bloque: en
              escritorio caben los cinco; si se suman centros o la pantalla es
              estrecha, la franja se desliza sin mover la página. En móvil cada
              bloque ocupa ~80 % para que asome el siguiente y se note que hay más.
            */}
            <ul className="franja-centros relative flex gap-3 overflow-x-auto px-4 py-3.5" aria-label="Centros">
              {alfabetico.map((c) => {
                const rc = porCentro.get(c.nombre);
                const dias = rc ? diasDesde(rc.ultimaFila) : null;
                const href = c.empresaId ? `/admin/empresas/${c.empresaId}` : null;
                return (
                  <li
                    key={c.nombre}
                    className="flex min-w-0 shrink-0 basis-[78%] flex-col border-l-[3px] pl-3 sm:basis-[13rem] lg:shrink lg:grow lg:basis-[11.5rem]"
                    style={{ borderColor: colorDe(c.nombre) }}
                  >
                    <h3 className="truncate text-[13.5px] font-semibold text-heading">
                      {href ? (
                        <Link href={href} className="rounded-sm hover:text-[var(--mac-acento)] hover:underline">
                          {c.nombre}
                        </Link>
                      ) : (
                        c.nombre
                      )}
                    </h3>
                    {rc ? (
                      <>
                        <p className="mt-1.5">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold first-letter:uppercase ${tonoAntiguedad(dias)}`}>
                            {textoAntiguedad(dias)}
                          </span>
                        </p>
                        <p className="mt-1.5 text-[11.5px] text-ink-soft tabular-nums">
                          Último registro: {fechaNumerica(rc.ultimaFila) ?? "sin registros"}
                        </p>
                        <dl className="mt-2 flex flex-wrap gap-1 text-[11px] font-semibold tabular-nums">
                          <div className="flex gap-1 rounded-md bg-riesgo-alto-suave px-1.5 py-0.5 text-[#a0281c]">
                            <dt>Alto</dt>
                            <dd>{numero(rc.alto)}</dd>
                          </div>
                          <div className="flex gap-1 rounded-md bg-riesgo-moderado-suave px-1.5 py-0.5 text-[#8a4a12]">
                            <dt>
                              Mod.<span className="sr-only">erado</span>
                            </dt>
                            <dd>{numero(rc.moderado)}</dd>
                          </div>
                          <div className="flex gap-1 rounded-md bg-riesgo-bajo-suave px-1.5 py-0.5 text-[#1e6b3e]">
                            <dt>Bajo</dt>
                            <dd>{numero(rc.bajo)}</dd>
                          </div>
                        </dl>
                      </>
                    ) : (
                      <>
                        <p className="mt-1.5">
                          <span className="inline-block rounded-full bg-[#fdeceb] px-2 py-0.5 text-[11px] font-semibold text-[#a0281c]">Sin respuesta</span>
                        </p>
                        <p className="mt-1.5 text-[11.5px] text-ink-soft">La base no respondió.</p>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/*
          Gráfica y tabla lado a lado desde 1280 px, como en el tablero. Entre
          1024 y 1279 la barra lateral deja ~750 px: con la tabla al lado la
          gráfica quedaría en ~450 px, así que la tabla baja.
        */}
        {reporte && lista.length ? (
          <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_18rem]">
            <EvolucionCentros centros={series} hoy={hoyClave} />
            <TablaTotalesCentros filas={filasTabla} hoy={hoyClave} />
          </div>
        ) : null}

        {/* ── Gestión de la plataforma ─────────────────────────────────── */}
        <section className="mt-12 border-t border-[var(--mac-separador)] pt-8" aria-labelledby="gestion">
          <h2 id="gestion" className="text-[20px] font-semibold tracking-tight text-heading">
            Gestión de la plataforma
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">Pendientes, centros, almacenamiento y cambios recientes del panel.</p>

          {faltanCentral.length ? (
            <div className="mt-5">
              <SinConexion faltan={faltanCentral} />
            </div>
          ) : gestion?.error ? (
            <div className="mt-5">
              <ErrorConsulta mensaje={gestion.error} />
            </div>
          ) : null}

          {tiles.length ? (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {tiles.map((t, i) => {
                // Con un número impar de cifras, en móvil la última ocupa la fila entera.
                const ancho = tiles.length % 2 === 1 && i === tiles.length - 1 ? "col-span-2 sm:col-span-1" : "";
                const cuerpo = (
                  <>
                    <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-soft">
                      <t.icono className="size-3.5 shrink-0 text-[var(--mac-acento)]" strokeWidth={2.25} aria-hidden />
                      <span className="truncate">{t.etiqueta}</span>
                    </div>
                    <p className="mt-2 text-[22px] leading-none font-semibold tracking-tight text-heading tabular-nums">{t.valor}</p>
                    <p className="mt-1.5 truncate text-[11.5px] text-ink-soft">{t.pie}</p>
                  </>
                );
                return t.href ? (
                  <Link key={t.etiqueta} href={t.href} className={`${tarjeta} ${ancho} block min-w-0 p-3.5 transition-transform active:scale-[0.99]`}>
                    {cuerpo}
                  </Link>
                ) : (
                  <div key={t.etiqueta} className={`${tarjeta} ${ancho} min-w-0 p-3.5`}>
                    {cuerpo}
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Requiere atención: compacto, con el resto a un clic. */}
          <section className={`${tarjeta} mt-3 overflow-hidden`} aria-labelledby="atencion">
            <h3
              id="atencion"
              className="flex items-center gap-2 border-b border-[var(--mac-separador)] px-4 py-2.5 text-[13px] font-semibold text-heading sm:px-5"
            >
              <AlertTriangle className="size-4 text-[var(--mac-acento)]" strokeWidth={2} aria-hidden />
              Requiere atención
              {pendientes.length ? (
                <span className="rounded-full bg-[var(--mac-acento)] px-1.5 text-[11px] leading-[18px] font-semibold text-white">
                  <span className="sr-only">Pendientes: </span>
                  {pendientes.length}
                </span>
              ) : null}
            </h3>
            {pendientes.length ? (
              <ListaPlegable filas={filasPendientes} visibles={AVISOS_VISIBLES} />
            ) : (
              <p className="flex items-center gap-3 px-4 py-3 text-[13px] text-ink-soft sm:px-5">
                <CheckCircle2 className="size-4 text-[#1e7a4d]" strokeWidth={2} aria-hidden />
                Todo en orden. No hay nada pendiente.
              </p>
            )}
          </section>

          {/* Centros: una tarjeta por centro con marca, tendencia y base. */}
          {fichas.length ? (
            <section className="mt-8" aria-labelledby="centros">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 id="centros" className="text-[15px] font-semibold text-heading">
                  Centros
                </h3>
                <Link href="/admin/centros" className="text-[12px] text-[var(--mac-acento)] hover:underline">
                  Ver tabla completa
                </Link>
              </div>
              <p className="mt-0.5 text-[12px] text-ink-soft">Primero los que piden atención; después, de más a menos encuestas con riesgo calculado.</p>
              {/*
                Dos columnas desde 640 px y tres desde 1280: entre 1024 y 1279 la
                barra lateral deja ~750 px, poco para tres tarjetas legibles.
                auto-rows-fr iguala todas las filas a la más alta, así el pie de
                cada tarjeta cae a la misma línea aunque una lleve una nota extra.
              */}
              <ul className="mt-3 grid auto-rows-fr gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {tarjetas.map((t, i) => (
                  <li key={t.nombre} className="min-w-0">
                    <TarjetaCentro datos={t} id={`spark-centro-${i}`} />
                  </li>
                ))}
                {reporte ? (
                  <li className={`min-w-0 ${spanPlataforma}`}>
                    <TarjetaPlataforma
                      centros={fichas.length}
                      caidos={reporte.caidos.length}
                      total={reporte.centros.reduce((s, c) => s + c.total, 0)}
                      nivel={{
                        alto: reporte.centros.reduce((s, c) => s + c.alto, 0),
                        moderado: reporte.centros.reduce((s, c) => s + c.moderado, 0),
                        bajo: reporte.centros.reduce((s, c) => s + c.bajo, 0),
                      }}
                      meses={tendencia(null)}
                      bytes={almacen ? almacen.totalBytes : null}
                      tablas={almacen ? almacen.centros.reduce((s, c) => s + c.tablas, 0) : null}
                    />
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {/*
            Almacenamiento y actividad lado a lado: tienen alturas parecidas (una
            fila por centro, seis eventos), así ninguna deja un hueco al lado.
            La evolución detallada por centro vive en /admin/evolucion; aquí ya
            la cubre la gráfica del reporte.
          */}
          {(() => {
            const almacenBloque = seguimiento?.almacen ? (
              seguimiento.almacen.datos ? (
                <SeccionAlmacenamiento datos={seguimiento.almacen.datos} />
              ) : (
                <section className={`${tarjeta} flex items-start gap-3 p-4 sm:p-5`} aria-labelledby="almacenamiento">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-riesgo-alto" strokeWidth={2} aria-hidden />
                  <div className="min-w-0">
                    <h3 id="almacenamiento" className="text-[13px] font-semibold text-heading">
                      No se pudo consultar el almacenamiento
                    </h3>
                    <p className="mt-1 font-mono text-[11px] break-all text-ink-soft">{seguimiento.almacen.error}</p>
                  </div>
                </section>
              )
            ) : null;
            const actividadBloque =
              gestion && !gestion.error ? (
                <section className={`${tarjeta} overflow-hidden`} aria-labelledby="actividad">
                  <div className="flex items-center justify-between border-b border-[var(--mac-separador)] px-4 py-3 sm:px-5">
                    <h3 id="actividad" className="text-[13px] font-semibold text-heading">
                      Actividad reciente
                    </h3>
                    <Link href="/admin/auditoria" className="text-[12px] text-[var(--mac-acento)] hover:underline">
                      Ver todo
                    </Link>
                  </div>
                  {gestion.actividad.length ? (
                    <ol className="divide-y divide-[var(--mac-separador)]">
                      {gestion.actividad.map((e) => (
                        <li key={e.id} className="px-4 py-2.5 sm:px-5">
                          <p className="text-[13px] break-words text-heading">{e.resumen}</p>
                          <p className="mt-0.5 text-[11px] text-ink-soft">{fechaHora(e.fecha)}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="px-4 py-3 text-[13px] text-ink-soft sm:px-5">Aún no hay cambios registrados en el panel.</p>
                  )}
                </section>
              ) : null;
            if (!almacenBloque && !actividadBloque) return null;
            return (
              <div
                className={`mt-8 grid gap-5 lg:items-start ${almacenBloque && actividadBloque ? "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" : ""}`}
              >
                {almacenBloque ? <div className="min-w-0">{almacenBloque}</div> : null}
                {actividadBloque ? <div className="min-w-0">{actividadBloque}</div> : null}
              </div>
            );
          })()}
        </section>
      </div>
    </div>
  );
}

/** Los últimos `n` meses hasta el actual, en hora de Bogotá, con la clave de la serie (AAAA-MM) y una etiqueta corta. */
function ultimosMeses(n: number) {
  const [a, m] = new Date()
    .toLocaleDateString("en-CA", { timeZone: "America/Bogota" })
    .split("-")
    .map(Number);
  return Array.from({ length: n }, (_, i) => {
    // Día 15 a mediodía: ningún huso horario lo empuja al mes vecino.
    const d = new Date(Date.UTC(a, m - 1 - (n - 1 - i), 15, 12));
    return {
      clave: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
      etiqueta: d.toLocaleDateString("es-CO", { month: "short", year: "numeric", timeZone: "UTC" }),
    };
  });
}

/**
 * Comparación del tamaño de cada base con barras horizontales.
 *
 * Las barras se escalan contra la base más grande (no contra el total): así la
 * mayor llena la fila y las demás se leen como fracción de ella, que es la
 * comparación que interesa. El porcentaje del total va en texto al lado.
 */
function SeccionAlmacenamiento({ datos }: { datos: Almacenamiento }) {
  const filas = [...datos.centros].sort((a, b) => b.bytes - a.bytes);
  const mayor = Math.max(1, ...filas.map((f) => f.bytes));
  const tablas = filas.reduce((s, f) => s + f.tablas, 0);

  return (
    <section className={`${tarjeta} overflow-hidden`} aria-labelledby="almacenamiento">
      {/* Título y total en la misma línea a cualquier ancho; la explicación va debajo y puede partirse. */}
      <div className="border-b border-[var(--mac-separador)] px-4 py-3 sm:px-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="almacenamiento" className="flex items-center gap-2 text-[13px] font-semibold text-heading">
            <HardDrive className="size-4 self-center text-[var(--mac-acento)]" strokeWidth={2} aria-hidden />
            Almacenamiento
          </h3>
          <p className="shrink-0 text-[20px] leading-none font-semibold tracking-tight text-heading tabular-nums">
            <span className="sr-only">Total: </span>
            {formatoBytes(datos.totalBytes)}
          </p>
        </div>
        <p className="mt-1 text-[12px] text-ink-soft">
          Datos e índices de la base de cada centro, según el catálogo de MySQL. {numero(tablas)} tablas, {numero(datos.totalRegistros)}{" "}
          registros.
        </p>
      </div>

      <ul className="divide-y divide-[var(--mac-separador)]">
        {filas.map((f) => {
          const pct = datos.totalBytes ? (f.bytes / datos.totalBytes) * 100 : 0;
          const pctTexto = `${pct.toLocaleString("es-CO", { maximumFractionDigits: pct < 10 ? 1 : 0 })} %`;
          return (
            <li key={f.centro} className="px-4 py-2.5 sm:px-5">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate font-medium text-heading">{f.centro}</span>
                {f.error ? (
                  <span className="shrink-0 text-[12px] text-[#a0281c]">sin dato</span>
                ) : (
                  <span className="shrink-0 text-ink-soft tabular-nums">
                    <span className="font-semibold text-heading">{formatoBytes(f.bytes)}</span> · {pctTexto}
                  </span>
                )}
              </div>
              {f.error ? (
                <p className="mt-1 truncate font-mono text-[11px] text-ink-soft" title={f.error}>
                  {f.error}
                </p>
              ) : (
                <>
                  <div
                    className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.05]"
                    role="img"
                    aria-label={`${f.centro}: ${formatoBytes(f.bytes)}, ${pctTexto} del total`}
                  >
                    <div className="h-full rounded-full bg-[var(--mac-acento)]" style={{ width: `${Math.max(1, (f.bytes / mayor) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-ink-soft">
                    {numero(f.tablas)} {f.tablas === 1 ? "tabla" : "tablas"}
                    {f.registros !== null ? ` · ${numero(f.registros)} registros en data` : ""}
                    {f.actualizado ? ` · cambios hasta ${fechaCorta(f.actualizado)}` : ""}
                  </p>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
