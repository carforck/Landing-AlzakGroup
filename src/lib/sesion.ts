import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { empresaPorSlug, ROLES, type Empresa, type Rol, type Seccion, puede } from "../tenants/config";
import {
  crearSesionDb,
  DURACION_SESION_H,
  fijarEmpresaSesion,
  leerSesionDb,
  nuevoToken,
  purgar,
  revocarSesionDb,
  sha256,
  tocarSesion,
  type SesionFila,
} from "./ingreso-db";
import { faltaConfiguracionCentral } from "./portal-central";
import type { RolEmpresa, RolPlataforma } from "./portal-roles";

/**
 * Sesión del portal CAPULMON.
 *
 * La sesión real es un token opaco aleatorio (32 bytes) en la cookie
 * `capulmon_sesion` (httpOnly, SameSite=Lax, Secure en producción). En la
 * base central (`sesiones`) sólo se guarda su sha256, con la persona, la
 * empresa activa, la caducidad (8 h) y si fue revocada. Así una sesión se
 * puede cortar en el acto: cerrar sesión, cerrar todas, cambiar o restablecer
 * la clave, desactivar la cuenta o quitarle la empresa.
 *
 * El rol NO viaja en la cookie: se lee de la membresía en cada petición, de
 * modo que un cambio de rol se aplica sin esperar a que la persona salga.
 *
 * Siguen existiendo dos vías más, ambas fuera de la base:
 *  - Simulador de desarrollo (PORTAL_SIN_LOGIN=1 en `next dev`, `?como=`).
 *  - Clave compartida del equipo (PORTAL_CLAVE). La usa hoy producción para
 *    la validación interna. A RETIRAR cuando el equipo entre con cuentas con
 *    rol de plataforma (superadmin/soporte) y el login por correo se publique.
 */

export const COOKIE_SESION = "capulmon_sesion";

/** Una jornada de trabajo. Pasado ese tiempo hay que volver a ingresar. */
const DURACION_S = DURACION_SESION_H * 60 * 60;

export type OrigenSesion = "cuenta" | "equipo" | "simulada";

export type Sesion = {
  /** Id de la cuenta central; null en la sesión de equipo y en la simulada. */
  usuarioId: number | null;
  /** Correo de la cuenta central; null en las otras vías. */
  correo: string | null;
  /**
   * Identificador para mostrar y para auditar: el correo de la cuenta,
   * "local" en la simulada o el usuario de PORTAL_USUARIO en la de equipo.
   */
  usuario: string;
  nombre: string;
  /** Slug de la empresa activa. Sale siempre de aquí, nunca de la URL. */
  empresa: string;
  /** Rol en la empresa activa, con los nombres de Shiny que usa el portal. */
  rol: Rol;
  rolPlataforma: RolPlataforma | null;
  /** Caducidad, en segundos desde epoch. */
  exp: number;
  origen: OrigenSesion;
};

/** Cuenta con sesión abierta, haya elegido empresa o no (selector de empresa). */
export type Cuenta = {
  /** sha256 del token: identifica la fila en `sesiones`. Nunca sale al navegador. */
  sesionId: string;
  usuarioId: number;
  correo: string;
  nombre: string;
  rolPlataforma: RolPlataforma | null;
  exp: number;
  /** null si aún no eligió empresa o la que tenía ya no le corresponde. */
  sesion: Sesion | null;
};

/**
 * Rol en el portal de una empresa: superadmin de ALZAK entra como `sa`; si no,
 * manda su membresía; soporte sin membresía entra como supervisor (consulta).
 */
export function rolEnEmpresa(membresia: RolEmpresa | null, plataforma: RolPlataforma | null): Rol | null {
  if (plataforma === "superadmin") return "sa";
  if (membresia) return membresia;
  if (plataforma === "soporte") return "supervisor";
  return null;
}

function opcionesCookie(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function ipCliente(): Promise<string | null> {
  const h = await headers();
  // Vercel y la mayoría de proxies ponen la IP real primero en x-forwarded-for.
  const reenviada = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (reenviada || h.get("x-real-ip") || null)?.slice(0, 45) ?? null;
}

// ── Cuenta (base central) ───────────────────────────────────────────────

function cuentaDeFila(f: SesionFila): Cuenta {
  let sesion: Sesion | null = null;
  const rol = f.empresa_slug && f.empresa_activa ? rolEnEmpresa(f.rol, f.rol_plataforma) : null;
  if (rol && f.empresa_slug && empresaPorSlug(f.empresa_slug)) {
    sesion = {
      usuarioId: f.usuario_id,
      correo: f.correo,
      usuario: f.correo,
      nombre: f.nombre,
      empresa: f.empresa_slug,
      rol,
      rolPlataforma: f.rol_plataforma,
      exp: f.exp,
      origen: "cuenta",
    };
  }
  return {
    sesionId: f.id,
    usuarioId: f.usuario_id,
    correo: f.correo,
    nombre: f.nombre,
    rolPlataforma: f.rol_plataforma,
    exp: f.exp,
    sesion,
  };
}

/**
 * Cuenta de la cookie de sesión, o null. Memorizada por petición (`cache`):
 * el layout y la página la piden los dos y no hace falta ir dos veces a la base.
 */
export const leerCuenta = cache(async (): Promise<Cuenta | null> => {
  const token = (await cookies()).get(COOKIE_SESION)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token) || faltaConfiguracionCentral().length) return null;
  const hash = sha256(token);
  let fila: SesionFila | null;
  try {
    fila = await leerSesionDb(hash);
  } catch {
    // Base central caída: sin sesión. Se falla cerrado.
    return null;
  }
  if (!fila) return null;
  // Última actividad, como mucho cada 5 minutos: no hace falta escribir en cada clic.
  if (fila.actualizar) await tocarSesion(hash).catch(() => {});
  return cuentaDeFila(fila);
});

/**
 * Abre una sesión nueva (siempre un token nuevo: si ya había una en este
 * navegador, se revoca, para que nadie pueda fijar una sesión de antemano).
 * Sólo desde server actions o route handlers, que son los que pueden poner cookies.
 */
export async function iniciarSesion(usuarioId: number, empresaId: number | null): Promise<void> {
  const almacen = await cookies();
  const previa = almacen.get(COOKIE_SESION)?.value;
  if (previa && /^[A-Za-z0-9_-]{43}$/.test(previa)) await revocarSesionDb(sha256(previa)).catch(() => {});

  const { token, hash } = nuevoToken();
  await crearSesionDb({
    hash,
    usuarioId,
    empresaId,
    ip: await ipCliente(),
    agente: (await headers()).get("user-agent"),
  });
  almacen.set(COOKIE_SESION, token, opcionesCookie(DURACION_S));
  await purgar().catch(() => {});
}

/** Cambia la empresa activa de la sesión actual (selector de empresa). */
export async function cambiarEmpresaActiva(sesionId: string, empresaId: number): Promise<void> {
  await fijarEmpresaSesion(sesionId, empresaId);
}

/** Cierra la sesión de este navegador: la revoca en la base y borra las cookies. */
export async function cerrarSesion(): Promise<void> {
  const almacen = await cookies();
  const token = almacen.get(COOKIE_SESION)?.value;
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token) && !faltaConfiguracionCentral().length) {
    await revocarSesionDb(sha256(token)).catch(() => {});
  }
  almacen.delete(COOKIE_SESION);
  almacen.delete(COOKIE_EQUIPO);
}

// ── Simulador de desarrollo ─────────────────────────────────────────────

/**
 * Entrada sin credenciales, SÓLO en `next dev` y con PORTAL_SIN_LOGIN=1.
 *
 * Sirve para revisar las vistas de cada empresa en localhost entrando por la
 * ruta (/portal/sura, /portal/foscal...) mientras no se tienen las claves a
 * mano. Las dos condiciones a la vez, para que no pueda colarse a producción:
 * `next build` fija NODE_ENV=production, así que aunque la variable llegara a
 * Vercel por error, esta rama no se ejecuta allí.
 */
export function sinLoginDesarrollo(): boolean {
  return process.env.NODE_ENV === "development" && process.env.PORTAL_SIN_LOGIN === "1";
}

/** Nombre de prueba por rol, para que la vista simulada se lea como la real. */
const NOMBRE_DEV: Record<Rol, string> = {
  sa: "Prueba Superadministrador",
  admin: "Prueba Administrador",
  supervisor: "Prueba Supervisor",
  encuestador: "Prueba Encuestador",
};

async function sesionDesarrollo(slug: string): Promise<Sesion | null> {
  if (!sinLoginDesarrollo() || !empresaPorSlug(slug)) return null;
  // Rol elegido con `?como=<rol>` (lo guarda el proxy); por defecto, admin.
  const pedido = (await cookies()).get("capulmon_rol_dev")?.value as Rol | undefined;
  const rol: Rol = pedido && ROLES.includes(pedido) ? pedido : "admin";
  return {
    usuarioId: null,
    correo: null,
    usuario: "local",
    nombre: NOMBRE_DEV[rol],
    empresa: slug,
    rol,
    rolPlataforma: null,
    exp: Math.floor(Date.now() / 1000) + DURACION_S,
    origen: "simulada",
  };
}

/**
 * Sesión vigente con empresa. `slugUrl` sólo se usa en las vías sin cuenta
 * (simulador y equipo), para saber qué empresa mostrar; con cuenta se ignora.
 *
 * Si hay cuenta pero sin empresa elegida, devuelve null y NO cae al simulador
 * ni a la vía de equipo: quien tiene cuenta entra siempre como sí mismo.
 */
export async function leerSesion(slugUrl?: string): Promise<Sesion | null> {
  const cuenta = await leerCuenta();
  if (cuenta) return cuenta.sesion;
  if (!slugUrl) return null;
  return (await sesionDesarrollo(slugUrl)) ?? (await sesionClaveCompartida(slugUrl));
}

// ── Clave compartida del equipo (a retirar) ─────────────────────────────

/**
 * Cookie de equipo: la deja el formulario de /acceso cuando se escribe la
 * clave compartida (PORTAL_USUARIO / PORTAL_CLAVE). Da paso a todas las
 * empresas, porque es para el equipo interno de ALZAK. Firmada con HMAC
 * (SESSION_SECRET); deja de valer si se quita PORTAL_CLAVE.
 *
 * A RETIRAR: cuando el equipo tenga cuentas con rol de plataforma, se quita
 * PORTAL_CLAVE y esta vía desaparece sola.
 */
export const COOKIE_EQUIPO = "capulmon_equipo";

function secreto(): Buffer {
  const s = process.env.SESSION_SECRET;
  // 32 caracteres como mínimo: por debajo, la firma se puede forzar.
  if (!s || s.length < 32) {
    throw new Error("SESSION_SECRET falta o es demasiado corta (mínimo 32 caracteres).");
  }
  return Buffer.from(s);
}

function firmar(cuerpo: string): string {
  return createHmac("sha256", secreto()).update(cuerpo).digest("base64url");
}

export function sellarEquipo(): { valor: string; maxAge: number } {
  const cuerpo = Buffer.from(JSON.stringify({ equipo: true, exp: Math.floor(Date.now() / 1000) + DURACION_S })).toString("base64url");
  return { valor: `${cuerpo}.${firmar(cuerpo)}`, maxAge: DURACION_S };
}

function equipoValido(valor: string | undefined): boolean {
  if (!valor || !process.env.PORTAL_CLAVE) return false;
  const [cuerpo, firma] = valor.split(".");
  if (!cuerpo || !firma) return false;
  const esperada = Buffer.from(firmar(cuerpo));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return false;
  try {
    const d = JSON.parse(Buffer.from(cuerpo, "base64url").toString()) as { equipo?: boolean; exp?: number };
    return d.equipo === true && typeof d.exp === "number" && d.exp > Date.now() / 1000;
  } catch {
    return false;
  }
}

/** Si quien navega entró como equipo (cookie del formulario o clave del navegador). */
export async function esEquipo(): Promise<boolean> {
  if (!process.env.PORTAL_CLAVE) return false;
  if ((await headers()).get("x-portal-clave") === "ok") return true;
  return equipoValido((await cookies()).get(COOKIE_EQUIPO)?.value);
}

/** Comprueba la clave compartida tecleada en /acceso, en tiempo constante. */
export function claveCompartidaValida(usuario: string, clave: string): boolean {
  const u = process.env.PORTAL_USUARIO || "alzak";
  const c = process.env.PORTAL_CLAVE;
  if (!c) return false;
  const a = Buffer.from(`${usuario}:${clave}`);
  const b = Buffer.from(`${u}:${c}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function opcionesCookieEquipo(maxAge: number) {
  return opcionesCookie(maxAge);
}

/**
 * Sesión del equipo cuando se entró con la clave compartida de PORTAL_CLAVE.
 *
 * Quien valida la clave es el proxy, que entonces añade `x-portal-clave: ok`
 * a la petición y borra cualquier cabecera igual que venga de fuera. Aquí se
 * exige además que PORTAL_CLAVE exista: sin ella esta vía no existe aunque la
 * cabecera apareciera.
 */
async function sesionClaveCompartida(slug: string): Promise<Sesion | null> {
  if (!empresaPorSlug(slug) || !(await esEquipo())) return null;
  return {
    usuarioId: null,
    correo: null,
    usuario: process.env.PORTAL_USUARIO || "alzak",
    nombre: "Equipo ALZAK",
    empresa: slug,
    rol: "admin",
    rolPlataforma: null,
    exp: Math.floor(Date.now() / 1000) + DURACION_S,
    origen: "equipo",
  };
}

// ── Puerta de cada página ───────────────────────────────────────────────

/**
 * Puerta de cada página del portal. Devuelve la sesión y la empresa que le
 * corresponde, o redirige.
 *
 * La empresa sale SIEMPRE de la sesión, nunca de la URL. Si alguien de Foscal
 * escribe /portal/sura, se le devuelve a /portal/foscal: la base que se
 * consulta no depende de nada que el visitante pueda teclear. Quien tiene
 * varias empresas cambia desde el selector (/acceso/empresa), no por la URL.
 */
export async function exigirSesion(
  slugUrl: string,
  seccion?: Seccion,
): Promise<{ sesion: Sesion; empresa: Empresa }> {
  const sesion = await leerSesion(slugUrl);
  if (!sesion) {
    // Cuenta válida sin empresa elegida (o la que tenía ya no le corresponde).
    if (await leerCuenta()) redirect("/acceso/empresa");
    redirect("/acceso");
  }

  const empresa = empresaPorSlug(sesion.empresa)!;
  if (slugUrl !== empresa.slug) redirect(`/portal/${empresa.slug}`);
  if (seccion && !puede(sesion.rol, seccion)) redirect(`/portal/${empresa.slug}`);

  return { sesion, empresa };
}
