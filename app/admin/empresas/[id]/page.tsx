import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, UserPlus } from "lucide-react";
import { FormConfirmar } from "../../../../src/components/admin/AccionesUsuario";
import { ErrorConsulta, MensajeOk, SinConexion } from "../../../../src/components/admin/Avisos";
import { FormEmpresa } from "../../../../src/components/admin/FormEmpresa";
import { HistorialCambios } from "../../../../src/components/admin/HistorialCambios";
import { botonPrimario, botonSecundario, pastilla, pastillaActiva, pastillaInactiva, tarjeta } from "../../../../src/components/admin/estilos";
import { diasDesde, fechaCorta, textoAntiguedad, tonoAntiguedad } from "../../../../src/components/admin/fechas";
import { cambiarEstadoEmpresa } from "../../../../src/lib/admin-acciones";
import { faltaConfiguracion, obtenerResumen, type ResumenCentro } from "../../../../src/lib/capulmon-db";
import {
  ETIQUETA_ROL_EMPRESA,
  faltaConfiguracionCentral,
  listarAuditoria,
  obtenerEmpresa,
  ROLES_EMPRESA,
  usuariosDeEmpresa,
} from "../../../../src/lib/portal-central";

export const metadata: Metadata = {
  title: "Empresa · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

/**
 * Ficha de una empresa: el sitio donde se ve y se gestiona todo lo suyo.
 * Las pestañas viajan en la URL (?vista=) para que el enlace se pueda
 * compartir y el botón de atrás funcione.
 */
const VISTAS = [
  { v: "resumen", t: "Resumen" },
  { v: "usuarios", t: "Personas" },
  { v: "ajustes", t: "Ajustes" },
  { v: "historial", t: "Historial" },
] as const;
type Vista = (typeof VISTAS)[number]["v"];

const NIVELES = [
  { clave: "alto", etiqueta: "Alto", fondo: "bg-riesgo-alto" },
  { clave: "moderado", etiqueta: "Moderado", fondo: "bg-riesgo-moderado" },
  { clave: "bajo", etiqueta: "Bajo", fondo: "bg-riesgo-bajo" },
] as const;

const PLURAL_ROL: Record<string, string> = {
  admin: "administradores",
  supervisor: "supervisores",
  encuestador: "encuestadores",
};

function iniciales(nombre: string) {
  return nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join("")
    .toUpperCase();
}

export default async function EmpresaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ creada?: string; vista?: string }>;
}) {
  const faltan = faltaConfiguracionCentral();
  if (faltan.length) return <SinConexion faltan={faltan} />;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const vista: Vista = VISTAS.find((x) => x.v === sp.vista)?.v ?? "resumen";

  const [empresa, miembros] = await Promise.all([obtenerEmpresa(id), usuariosDeEmpresa(id)]);
  if (!empresa) notFound();

  // Las cifras de su base sólo se piden en la pestaña que las muestra: editar
  // los ajustes no debe cargar el servidor de los clientes.
  let registros: ResumenCentro | null = null;
  let errorRegistros: string | null = null;
  const sinDatos = faltaConfiguracion().length > 0;
  if (vista === "resumen" && !sinDatos) {
    try {
      const r = await obtenerResumen([{ nombre: empresa.nombre, esquema: empresa.esquema, empresaId: empresa.id, slug: empresa.slug }]);
      registros = r.centros[0] ?? null;
      if (!registros) errorRegistros = `No se pudo leer la base ${empresa.esquema}.`;
    } catch (e) {
      errorRegistros = e instanceof Error ? e.message : "Error desconocido";
    }
  }
  const historial = vista === "historial" ? await listarAuditoria({ tipo: "empresa", objetoId: id, limite: 50 }) : [];

  const activos = miembros.filter((m) => m.activo);
  const porRol = ROLES_EMPRESA.map((rol) => ({ rol, n: activos.filter((m) => m.rol === rol).length })).filter((x) => x.n > 0);
  const dias = registros ? diasDesde(registros.ultimoRegistro) : null;
  const base = `/admin/empresas/${empresa.id}`;
  const nuevoUsuario = `/admin/usuarios/nuevo?empresa=${empresa.id}`;

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span
              aria-hidden
              className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white shadow-sm"
              style={{ background: empresa.color_primario }}
            >
              {empresa.nombre.replace(/^(EPS|IPS|Clínica)\s+/i, "").charAt(0)}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="display">{empresa.nombre}</h1>
                <span className={empresa.activa ? pastillaActiva : pastillaInactiva}>{empresa.activa ? "Activa" : "Inactiva"}</span>
                {empresa.prueba ? <span className={`${pastilla} bg-amber-100 text-amber-900`}>Prueba</span> : null}
              </div>
              <p className="mt-0.5 font-mono text-[12px] text-ink-soft">
                /portal/{empresa.slug} · {empresa.esquema}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/portal/${empresa.slug}`} target="_blank" rel="noreferrer" className={botonSecundario}>
              <ExternalLink className="size-3.5" strokeWidth={2.25} /> Abrir su portal
            </a>
            <Link href={nuevoUsuario} className={botonPrimario}>
              <UserPlus className="size-3.5" strokeWidth={2.25} /> Agregar persona
            </Link>
          </div>
        </div>

        {sp.creada === "1" ? (
          <div className="mt-5">
            <MensajeOk texto="Empresa creada. Ahora agregue las personas que tendrán acceso." />
          </div>
        ) : null}

        <nav className="mac-segmentado mt-6 max-w-full overflow-x-auto" aria-label="Secciones de la empresa">
          {VISTAS.map((x) => (
            <Link
              key={x.v}
              href={x.v === "resumen" ? base : `${base}?vista=${x.v}`}
              aria-current={vista === x.v ? "page" : undefined}
              className="mac-segmento"
            >
              {x.t}
              {x.v === "usuarios" ? <span className="ml-1.5 text-ink-soft tabular-nums">{miembros.length}</span> : null}
            </Link>
          ))}
        </nav>

        <div className="mt-5">
          {vista === "resumen" ? (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className={`${tarjeta} p-4`}>
                  <p className="text-[12px] font-medium text-ink-soft">Encuestas registradas</p>
                  <p className="mt-2 text-[28px] leading-none font-semibold tracking-tight text-heading tabular-nums">
                    {registros ? registros.total.toLocaleString("es-CO") : "Sin datos"}
                  </p>
                  <p className="mt-1.5 text-[12px] text-ink-soft">en {empresa.esquema}</p>
                </div>
                <div className={`${tarjeta} p-4`}>
                  <p className="text-[12px] font-medium text-ink-soft">Último registro</p>
                  <p className="mt-2 text-[20px] leading-tight font-semibold text-heading">
                    {registros ? fechaCorta(registros.ultimoRegistro) : "Sin datos"}
                  </p>
                  {registros ? (
                    <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${tonoAntiguedad(dias)}`}>
                      {textoAntiguedad(dias)}
                    </span>
                  ) : null}
                </div>
                <Link href={`${base}?vista=usuarios`} className={`${tarjeta} block p-4 transition-transform active:scale-[0.99]`}>
                  <p className="text-[12px] font-medium text-ink-soft">Personas con acceso</p>
                  <p className="mt-2 text-[28px] leading-none font-semibold tracking-tight text-heading tabular-nums">{activos.length}</p>
                  <p className="mt-1.5 text-[12px] text-ink-soft">
                    {porRol.length
                      ? porRol.map((x) => `${x.n} ${x.n === 1 ? ETIQUETA_ROL_EMPRESA[x.rol].toLowerCase() : PLURAL_ROL[x.rol]}`).join(" · ")
                      : "ninguna todavía"}
                  </p>
                </Link>
              </div>

              {sinDatos ? (
                <p className="text-[13px] text-ink-soft">Sin conexión a las bases de los centros: no se muestran sus cifras.</p>
              ) : errorRegistros ? (
                <ErrorConsulta mensaje={errorRegistros} />
              ) : registros && registros.total > 0 ? (
                <section className={`${tarjeta} p-5`}>
                  <h2 className="text-[13px] font-semibold text-heading">Reparto por nivel de riesgo</h2>
                  <div
                    className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-black/[0.05]"
                    role="img"
                    aria-label={NIVELES.map((n) => `Riesgo ${n.etiqueta.toLowerCase()}: ${registros[n.clave]}`).join(", ")}
                  >
                    {NIVELES.map((n) => (
                      <span key={n.clave} className={n.fondo} style={{ width: `${(registros[n.clave] / registros.total) * 100}%` }} />
                    ))}
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-3">
                    {NIVELES.map((n) => (
                      <div key={n.clave}>
                        <dt className="flex items-center gap-1.5 text-[12px] text-ink-soft">
                          <span className={`size-2 rounded-full ${n.fondo}`} /> Riesgo {n.etiqueta.toLowerCase()}
                        </dt>
                        <dd className="mt-1 text-[17px] font-semibold text-heading tabular-nums">
                          {registros[n.clave].toLocaleString("es-CO")}
                          <span className="ml-1.5 text-[12px] font-normal text-ink-soft">
                            {Math.round((registros[n.clave] / registros.total) * 100)} %
                          </span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : registros ? (
                <p className="text-[13px] text-ink-soft">Su base aún no tiene encuestas registradas.</p>
              ) : null}
            </div>
          ) : vista === "usuarios" ? (
            <section className={`${tarjeta} overflow-hidden`}>
              {miembros.length ? (
                <ul className="divide-y divide-[var(--mac-separador)]">
                  {miembros.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={`/admin/usuarios/${m.id}`}
                        className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-[var(--mac-hover)]"
                      >
                        <span
                          aria-hidden
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-[12px] font-semibold text-ink-soft"
                        >
                          {iniciales(m.nombre)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium text-heading">{m.nombre}</span>
                          <span className="block truncate text-[12px] text-ink-soft">{m.correo}</span>
                        </span>
                        <span className={pastillaInactiva}>{ETIQUETA_ROL_EMPRESA[m.rol]}</span>
                        {!m.activo ? (
                          <span className={pastillaInactiva}>Inactivo</span>
                        ) : m.debe_cambiar_clave ? (
                          <span className={pastillaInactiva}>Clave temporal</span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="px-5 py-10 text-center">
                  <p className="text-[13px] text-ink-soft">Nadie tiene acceso a {empresa.nombre} todavía.</p>
                  <Link href={nuevoUsuario} className={`${botonPrimario} mt-4`}>
                    <UserPlus className="size-3.5" strokeWidth={2.25} /> Agregar la primera persona
                  </Link>
                </div>
              )}
              <p className="border-t border-[var(--mac-separador)] px-5 py-2.5 text-[12px] text-ink-soft">
                Para dar acceso a alguien que ya existe, ábralo en Usuarios y use «Dar acceso a otra empresa».
              </p>
            </section>
          ) : vista === "ajustes" ? (
            <div className="space-y-5">
              <FormEmpresa empresa={empresa} />
              <section className={`${tarjeta} flex flex-wrap items-center justify-between gap-4 p-5`}>
                <div>
                  <h2 className="text-[13px] font-semibold text-heading">{empresa.activa ? "Desactivar empresa" : "Reactivar empresa"}</h2>
                  <p className="mt-0.5 text-[12px] text-ink-soft">
                    {empresa.activa
                      ? "Nadie de la empresa podrá ingresar y deja de contar en el seguimiento. No se borra nada."
                      : "Vuelve a contar en el seguimiento y sus personas pueden ingresar."}
                  </p>
                </div>
                <FormConfirmar
                  accion={cambiarEstadoEmpresa}
                  campos={{ id: empresa.id, activa: empresa.activa ? "0" : "1" }}
                  texto={empresa.activa ? "Desactivar" : "Reactivar"}
                  pregunta={
                    empresa.activa
                      ? `Mientras esté inactiva, nadie de ${empresa.nombre} podrá ingresar. ¿Desactivar?`
                      : `¿Reactivar ${empresa.nombre}?`
                  }
                  peligro={empresa.activa}
                />
              </section>
            </div>
          ) : (
            <section className={`${tarjeta} p-5`}>
              <HistorialCambios eventos={historial} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
