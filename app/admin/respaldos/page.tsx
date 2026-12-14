import type { Metadata } from "next";
import { AlertTriangle, Lock, ShieldAlert } from "lucide-react";
import { ErrorConsulta, SinConexion } from "../../../src/components/admin/Avisos";
import { DescargarRespaldo } from "../../../src/components/admin/DescargarRespaldo";
import { pastilla, pastillaActiva, pastillaInactiva, tarjeta } from "../../../src/components/admin/estilos";
import { fechaHora } from "../../../src/components/admin/HistorialCambios";
import {
  faltaConfiguracionCentral,
  listarEmpresas,
  respaldosRecientes,
  ultimosRespaldos,
  type EmpresaFila,
  type RespaldoFila,
} from "../../../src/lib/portal-central";
import { estadoDescarga } from "../../../src/lib/respaldos";

export const metadata: Metadata = {
  title: "Respaldos · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

const pastillaAlerta = `${pastilla} bg-[#fdeceb] text-[#a0281c] dark:bg-red-950/40 dark:text-red-200`;
const pastillaAviso = `${pastilla} bg-[#fdf0e3] text-[#8a4a12] dark:bg-amber-900/30 dark:text-amber-200`;

function tamano(bytes: number | null) {
  if (bytes === null) return "sin dato";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toLocaleString("es-CO", { maximumFractionDigits: 1 })} KB`;
  return `${(kb / 1024).toLocaleString("es-CO", { maximumFractionDigits: 1 })} MB`;
}

function duracion(ms: number | null) {
  if (ms === null) return "sin dato";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toLocaleString("es-CO", { maximumFractionDigits: 1 })} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

function antiguedad(horas: number) {
  if (horas < 1) return "hace menos de 1 h";
  if (horas < 48) return `hace ${horas} h`;
  return `hace ${Math.floor(horas / 24)} días`;
}

/** Último respaldo de un origen para una empresa, con la insignia que corresponda. */
function Ultimo({ r, automatico }: { r: RespaldoFila | undefined; automatico: boolean }) {
  if (!r) {
    return (
      <span className="flex flex-wrap items-center gap-1.5 text-ink-soft">
        Nunca
        {automatico ? <span className={pastillaAviso}>Sin respaldo</span> : null}
      </span>
    );
  }
  const viejo = automatico && r.horas >= 24;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="tabular-nums text-heading">{fechaHora(r.inicio)}</span>
      {r.estado === "ok" ? <span className="text-xs text-ink-soft tabular-nums">{tamano(r.bytes)}</span> : null}
      {r.estado === "error" ? (
        <span className={pastillaAlerta} title={r.error ?? undefined}>
          Falló
        </span>
      ) : viejo ? (
        <span className={pastillaAviso}>{antiguedad(r.horas)}</span>
      ) : (
        <span className={pastillaActiva}>{automatico ? antiguedad(r.horas) : "ok"}</span>
      )}
    </span>
  );
}

function FichaCentro({ e, ultimos, habilitada }: { e: EmpresaFila; ultimos: RespaldoFila[]; habilitada: boolean }) {
  const auto = ultimos.find((r) => r.empresa_id === e.id && r.origen === "automatico");
  const manual = ultimos.find((r) => r.empresa_id === e.id && r.origen === "descarga");
  return (
    <li className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center">
      <div className="min-w-0 lg:w-56 lg:shrink-0">
        <p className="flex flex-wrap items-center gap-2 font-medium text-heading">
          <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: e.color_primario }} />
          {e.nombre}
          {e.prueba ? <span className={`${pastilla} bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200`}>Prueba</span> : null}
        </p>
        <p className="mt-0.5 font-mono text-xs break-all text-ink-soft">{e.esquema}</p>
      </div>
      <dl className="grid min-w-0 flex-1 gap-3 text-[13px] sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold tracking-wide text-ink-soft uppercase">Último automático</dt>
          <dd className="mt-1">
            {/* La empresa de prueba no entra en el respaldo automático: no se marca como pendiente. */}
            {e.prueba && !auto ? <span className="text-ink-soft">No aplica</span> : <Ultimo r={auto} automatico />}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold tracking-wide text-ink-soft uppercase">Última descarga</dt>
          <dd className="mt-1">
            <Ultimo r={manual} automatico={false} />
            {manual?.actor ? <span className="mt-0.5 block font-mono text-[11px] text-ink-soft">{manual.actor}</span> : null}
          </dd>
        </div>
      </dl>
      <div className="lg:shrink-0">
        <DescargarRespaldo empresaId={e.id} nombre={e.nombre} esquema={e.esquema} habilitada={habilitada} />
      </div>
    </li>
  );
}

export default async function RespaldosPage() {
  const faltan = faltaConfiguracionCentral();
  const descarga = estadoDescarga();
  let empresas: EmpresaFila[] = [];
  let ultimos: RespaldoFila[] = [];
  let historial: RespaldoFila[] = [];
  let error: string | null = null;
  if (!faltan.length) {
    try {
      [empresas, ultimos, historial] = await Promise.all([listarEmpresas(), ultimosRespaldos(), respaldosRecientes(30)]);
    } catch (e) {
      error = e instanceof Error ? e.message : "Error desconocido";
    }
  }
  const activas = empresas.filter((e) => e.activa);
  const reales = activas.filter((e) => !e.prueba);
  const prueba = activas.filter((e) => e.prueba);

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-6xl">
        <p className="eyebrow">Gestión</p>
        <h1 className="display mt-4 text-[2rem] sm:text-[2.5rem]">Respaldos</h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          Copias de seguridad de la base de cada centro, en SQL comprimido (.sql.gz): el respaldo automático diario y las descargas
          hechas desde aquí.
        </p>

        <div
          role="note"
          className="mt-8 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 dark:border-red-900 dark:bg-red-950/30"
        >
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-700 dark:text-red-300" strokeWidth={2} />
          <div className="text-[13px] leading-relaxed text-red-950 dark:text-red-100">
            <p className="font-semibold">Las copias contienen datos personales y de salud de pacientes (Ley 1581 de 2012).</p>
            <p className="mt-1">
              Guárdelas en un lugar seguro y cifrado, no las envíe por correo ni por chat ni las suba a carpetas compartidas, y
              bórrelas cuando ya no se necesiten. Cada descarga queda en la auditoría.
            </p>
          </div>
        </div>

        {descarga.habilitada ? null : (
          <div className="mt-3 flex items-start gap-3 rounded-2xl border border-hairline bg-surface p-5">
            <Lock className="mt-0.5 size-5 shrink-0 text-ink-soft" strokeWidth={2} />
            <p className="text-[13px] leading-relaxed text-ink-soft">
              <span className="font-semibold text-heading">Descarga apagada.</span> {descarga.motivo}
            </p>
          </div>
        )}

        <div className="mt-8">
          {faltan.length ? (
            <SinConexion faltan={faltan} />
          ) : error ? (
            <ErrorConsulta mensaje={error} />
          ) : (
            <>
              <h2 className="text-[13px] font-semibold text-heading">Centros</h2>
              <ul className={`${tarjeta} mt-3 divide-y divide-hairline`}>
                {reales.length === 0 ? (
                  <li className="p-8 text-center text-sm text-ink-soft">No hay centros activos.</li>
                ) : (
                  reales.map((e) => <FichaCentro key={e.id} e={e} ultimos={ultimos} habilitada={descarga.habilitada} />)
                )}
              </ul>

              {prueba.length ? (
                <>
                  <h2 className="mt-8 text-[13px] font-semibold text-heading">De prueba</h2>
                  <p className="mt-1 text-xs text-ink-soft">No entran en el respaldo automático.</p>
                  <ul className={`${tarjeta} mt-3 divide-y divide-hairline`}>
                    {prueba.map((e) => (
                      <FichaCentro key={e.id} e={e} ultimos={ultimos} habilitada={descarga.habilitada} />
                    ))}
                  </ul>
                </>
              ) : null}

              <h2 className="mt-10 text-[13px] font-semibold text-heading">Historial reciente</h2>
              <p className="mt-1 text-xs text-ink-soft">Las últimas 30 copias, automáticas y descargas.</p>
              <div className={`${tarjeta} mt-3 overflow-x-auto`}>
                <table className="w-full min-w-[44rem] text-sm">
                  <thead>
                    <tr className="border-b border-hairline text-left">
                      {["Fecha", "Centro", "Origen", "Estado", "Tamaño", "Duración"].map((h, i) => (
                        <th
                          key={h}
                          className={`px-5 py-3.5 text-xs font-semibold tracking-wide text-ink-soft uppercase ${i >= 4 ? "text-right" : ""}`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {historial.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-10 text-center text-ink-soft">
                          Aún no hay copias registradas.
                        </td>
                      </tr>
                    ) : (
                      historial.map((r) => (
                        <tr key={r.id}>
                          <td className="px-5 py-3 whitespace-nowrap text-xs text-ink-soft tabular-nums">{fechaHora(r.inicio)}</td>
                          <td className="px-5 py-3">
                            <span className="text-heading">{r.empresa_nombre ?? "Empresa borrada"}</span>
                            <span className="block font-mono text-[11px] text-ink-soft">{r.esquema}</span>
                          </td>
                          <td className="px-5 py-3">
                            <span className={pastillaInactiva}>{r.origen === "automatico" ? "Automático" : "Descarga"}</span>
                          </td>
                          <td className="px-5 py-3">
                            {r.estado === "ok" ? (
                              <span className={pastillaActiva}>ok</span>
                            ) : (
                              <span className="flex items-start gap-1.5">
                                <span className={pastillaAlerta}>Error</span>
                                {r.error ? <span className="text-xs text-ink-soft">{r.error}</span> : null}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap tabular-nums text-heading">
                            {r.estado === "ok" ? tamano(r.bytes) : "sin dato"}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap tabular-nums text-ink-soft">{duracion(r.duracion_ms)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <section className={`${tarjeta} mt-10 p-5`}>
          <h2 className="flex items-center gap-2 text-[13px] font-semibold text-heading">
            <AlertTriangle className="size-4 text-riesgo-alto" strokeWidth={2.25} />
            Cómo restaurar
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
            La copia trae cada tabla con <code className="font-mono text-xs">DROP TABLE IF EXISTS</code>:{" "}
            <strong className="text-heading">sobrescribe las tablas del mismo nombre</strong> en la base destino. Pruebe primero en una
            base vacía y nunca la cargue sobre la base en producción sin un respaldo previo.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-black/[0.04] p-3 font-mono text-xs text-heading dark:bg-white/[0.06]">
            {"gunzip -c archivo.sql.gz | mysql -u <usuario> -p <nombre_base>"}
          </pre>
        </section>
      </div>
    </div>
  );
}
