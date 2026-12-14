import Image from "next/image";
import type { ReactNode } from "react";
import { Check, Clock, KeyRound, LogOut, Minus, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { CambiarClave } from "../../../../src/components/portal/CambiarClave";
import { MIN_CLAVE } from "../../../../src/lib/perfil";
import { cuentaPropia, faltaConfiguracionCentral, type CuentaPropia } from "../../../../src/lib/portal-central";
import { sesionesAbiertas } from "../../../../src/lib/ingreso-db";
import { exigirSesion } from "../../../../src/lib/sesion";
import { ETIQUETA_ROL, PERMISOS, puede, type Rol, type Seccion } from "../../../../src/tenants/config";
import { salir, salirDeTodos } from "../../../acceso/actions";

export const dynamic = "force-dynamic";

/**
 * Lo que significa cada sección para quien la usa. Es un Record sobre
 * `Seccion`: si mañana se suma una sección a PERMISOS, TypeScript obliga a
 * describirla aquí. QUIÉN puede cada cosa no se escribe aquí, sale de `puede()`.
 */
const QUE_PERMITE: Record<Seccion, string> = {
  tablero: "Ver el tablero con los indicadores de la empresa",
  registros: "Ver y descargar los registros de las encuestas",
  encuesta: "Diligenciar encuestas",
  usuarios: "Gestionar las personas con acceso a la empresa",
};

const DESCRIPCION_ROL: Record<Rol, string> = {
  sa: "Tiene acceso completo al portal de la empresa.",
  admin: "Administra el portal de la empresa: ve sus datos y decide quién tiene acceso.",
  supervisor: "Sigue el avance de la empresa: consulta el tablero y los registros.",
  encuestador: "Aplica la encuesta de riesgo a las personas.",
};

function iniciales(nombre: string): string {
  const partes = nombre.split(/\s+/).filter(Boolean);
  return ((partes[0]?.charAt(0) ?? "") + (partes[1]?.charAt(0) ?? "")).toUpperCase() || "?";
}

/** Cuenta central de la persona, o por qué no se encontró (sin distinguir de más). */
async function buscarCuenta(slug: string, correo: string | null): Promise<CuentaPropia | "sin-cuenta" | "error"> {
  if (!correo || faltaConfiguracionCentral().length) return "sin-cuenta";
  try {
    return (await cuentaPropia(slug, correo)) ?? "sin-cuenta";
  } catch {
    return "error";
  }
}

/**
 * Mi perfil: quién es la persona dentro del portal, qué le permite su rol y,
 * si su cuenta ya vive en la base central, el cambio de contraseña. Abierta a
 * todos los roles, por eso `exigirSesion` va sin sección.
 */
export default async function PerfilPage({ params }: { params: Promise<{ empresa: string }> }) {
  const { empresa: slug } = await params;
  const { sesion, empresa } = await exigirSesion(slug);
  const [cuenta, abiertas] = await Promise.all([
    buscarCuenta(empresa.slug, sesion.correo),
    sesion.usuarioId !== null ? sesionesAbiertas(sesion.usuarioId).catch(() => null) : null,
  ]);

  // De dónde viene la sesión lo dice la propia sesión: cuenta, equipo (clave compartida) o simulada (desarrollo).
  const equipo = sesion.origen === "equipo";
  const simulada = sesion.origen === "simulada";
  const corto = empresa.logoCorto ?? empresa.logo;
  const vence = new Date(sesion.exp * 1000).toLocaleString("es-CO", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Bogota",
  });

  const secciones = Object.keys(PERMISOS) as Seccion[];
  const permitidas = secciones.filter((s) => puede(sesion.rol, s));
  const negadas = secciones.filter((s) => !puede(sesion.rol, s));

  const ingreso = equipo
    ? "Equipo ALZAK (clave compartida)"
    : simulada
      ? "Sesión simulada de desarrollo"
      : typeof cuenta === "object"
        ? "Cuenta de la plataforma ALZAK"
        : "Cuenta de la aplicación anterior";

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 lg:px-10 lg:py-10">
      <p className="text-sm text-ink-soft">{empresa.nombre}</p>
      <h1 className="display mt-1 text-[1.9rem]">Mi perfil</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
        Sus datos de ingreso y lo que puede hacer en el portal con su rol.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* ── Datos ───────────────────────────────────────────────────── */}
        <section aria-labelledby="perfil-datos" className="min-w-0 rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <div
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--t-primario)] text-lg font-semibold text-white"
            >
              {iniciales(sesion.nombre)}
            </div>
            <div className="min-w-0">
              <h2 id="perfil-datos" className="text-lg font-semibold break-words text-heading">
                {sesion.nombre}
              </h2>
              <span className="mt-1 inline-block rounded-full bg-[var(--t-suave)] px-2.5 py-0.5 text-xs font-medium text-[var(--t-profundo)]">
                {ETIQUETA_ROL[sesion.rol]}
              </span>
            </div>
          </div>

          <dl className="mt-6 divide-y divide-hairline border-t border-hairline text-sm">
            <Dato termino={sesion.correo ? "Correo" : "Usuario"}>
              <span className="break-all">{sesion.correo ?? sesion.usuario}</span>
            </Dato>
            <Dato termino="Empresa">
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 shrink-0 items-center rounded-lg border border-hairline bg-white px-2">
                  <Image src={corto} alt="" className="max-h-6 w-auto object-contain" sizes="96px" />
                </span>
                <span className="min-w-0 break-words">{empresa.nombre}</span>
              </span>
            </Dato>
            <Dato termino="Ingreso">{ingreso}</Dato>
          </dl>
        </section>

        {/* ── Permisos del rol ────────────────────────────────────────── */}
        <section aria-labelledby="perfil-rol" className="min-w-0 rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-2 text-[var(--t-profundo)]">
            <ShieldCheck className="size-5 shrink-0" strokeWidth={2} />
            <h2 id="perfil-rol" className="font-semibold text-heading">
              Qué puede hacer como {ETIQUETA_ROL[sesion.rol].toLowerCase()}
            </h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">{DESCRIPCION_ROL[sesion.rol]}</p>

          <ul className="mt-5 space-y-2.5 text-sm">
            {permitidas.map((s) => (
              <li key={s} className="flex items-start gap-3 text-heading">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--t-primario)] text-white">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                <span>{QUE_PERMITE[s]}</span>
              </li>
            ))}
            <li className="flex items-start gap-3 text-heading">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--t-primario)] text-white">
                <Check className="size-3" strokeWidth={3} />
              </span>
              <span>Consultar su perfil y la información del portal</span>
            </li>
          </ul>

          {negadas.length ? (
            <>
              <p className="mt-6 text-xs font-medium tracking-wide text-ink-soft uppercase">No incluido en su rol</p>
              <ul className="mt-3 space-y-2.5 text-sm">
                {negadas.map((s) => (
                  <li key={s} className="flex items-start gap-3 text-ink-soft">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-hairline">
                      <Minus className="size-3" strokeWidth={2.5} />
                    </span>
                    <span>{QUE_PERMITE[s]}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs leading-relaxed text-ink-soft">
                Si necesita otro rol, pídalo al administrador de su empresa.
              </p>
            </>
          ) : null}
        </section>

        {/* ── Contraseña ──────────────────────────────────────────────── */}
        <section aria-labelledby="perfil-clave" className="min-w-0 rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-2 text-[var(--t-profundo)]">
            <KeyRound className="size-5 shrink-0" strokeWidth={2} />
            <h2 id="perfil-clave" className="font-semibold text-heading">
              Contraseña
            </h2>
          </div>
          {typeof cuenta === "object" ? (
            <div className="mt-4">
              {cuenta.debeCambiarClave ? (
                <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
                  Está usando una contraseña temporal. Cámbiela por una propia.
                </p>
              ) : null}
              <CambiarClave slug={empresa.slug} minimo={MIN_CLAVE} correo={cuenta.correo} />
            </div>
          ) : (
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-soft">
              {cuenta === "error" ? (
                <p>No se pudo consultar su cuenta en este momento. Intente de nuevo en unos minutos.</p>
              ) : equipo ? (
                <p>
                  Ingresó con la clave compartida del equipo ALZAK. Esa clave no se cambia desde el portal: la gestiona
                  ALZAK.
                </p>
              ) : (
                <>
                  <p>
                    {sesion.origen === "cuenta"
                      ? "Como personal de ALZAK sin membresía en esta empresa, cambie su contraseña con «¿Olvidó su contraseña?» en la pantalla de ingreso."
                      : "Esta sesión no corresponde a una cuenta de la plataforma, así que aquí no hay contraseña que cambiar."}
                  </p>
                </>
              )}
            </div>
          )}
        </section>

        {/* ── Sesión ──────────────────────────────────────────────────── */}
        <section aria-labelledby="perfil-sesion" className="min-w-0 self-start rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-2 text-[var(--t-profundo)]">
            <Clock className="size-5 shrink-0" strokeWidth={2} />
            <h2 id="perfil-sesion" className="font-semibold text-heading">
              Sesión
            </h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            {/* Sin punto tras la hora: es-CO ya la cierra con "a. m." o "p. m.". */}
            Su sesión vence el <span className="font-medium text-heading">{vence}</span> y después tendrá que
            ingresar de nuevo.
          </p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <form action={salir}>
              <button
                type="submit"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-surface px-5 text-sm font-medium text-heading transition-colors hover:border-[var(--t-primario)] sm:w-auto"
              >
                <LogOut className="size-4 shrink-0" strokeWidth={2} />
                Cerrar sesión
              </button>
            </form>
            {/* Sólo con cuenta real: revoca en la base todas sus sesiones, también las de otros equipos. */}
            {sesion.origen === "cuenta" ? (
              <form action={salirDeTodos}>
                <button
                  type="submit"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-surface px-5 text-sm font-medium text-heading transition-colors hover:border-[var(--t-primario)] sm:w-auto"
                >
                  <MonitorSmartphone className="size-4 shrink-0" strokeWidth={2} />
                  Cerrar sesión en todos los dispositivos
                </button>
              </form>
            ) : null}
          </div>
          {typeof abiertas === "number" && abiertas > 1 ? (
            <p className="mt-3 text-xs text-ink-soft">Tiene {abiertas} sesiones abiertas, contando esta.</p>
          ) : null}
        </section>
      </div>
    </main>
  );
}

function Dato({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[7rem_1fr] sm:gap-4">
      <dt className="text-ink-soft">{termino}</dt>
      <dd className="min-w-0 text-heading">{children}</dd>
    </div>
  );
}
