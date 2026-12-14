import "server-only";
import type mysql from "mysql2/promise";
import { empresaPorSlug, type Rol } from "../tenants/config";
import { correoInvitacion, correoLocal, correoRecuperar, enviarCorreo, urlBase } from "./correo";
import {
  anularTokens,
  crearToken,
  cuentaPorCorreo,
  cuentaPorId,
  empresasDeCuenta,
  formatoToken,
  migradosDeEsquema,
  nuevoToken,
  sha256,
  tokenVigente,
  type CuentaIngreso,
} from "./ingreso-db";
import { listarUsuarios, type UsuarioEmpresa } from "./portal-db";
import { conAuditoria, insertarAuditoria, poolCentral, type EmpresaFila } from "./portal-central";
import type { RolEmpresa } from "./portal-roles";
import { iniciarSesion } from "./sesion";

/**
 * Reglas del ingreso por correo que comparten varias pantallas y paneles:
 * a dónde va alguien al entrar, invitaciones, enlaces de recuperación y la
 * migración de cuentas de Shiny.
 *
 * Sin "use server" a propósito: estas funciones reciben ids y correos ya
 * validados por quien llama (las acciones comprueban sesión y permisos). Si
 * se pudieran invocar desde el navegador, cualquiera podría invitarse solo.
 */

export const MINUTOS_RECUPERAR = 30;
export const HORAS_INVITACION = 72;
export const MINUTOS_PUENTE = 20;
export const MINUTOS_CODIGO = 10;
export const MAX_INTENTOS_CODIGO = 5;
/** Mismo mínimo que el cambio de clave en "Mi perfil". */
export { MIN_CLAVE } from "./perfil";

/** Cookie con el token del puente desde Shiny (httpOnly, sólo viaja a /acceso). */
export const COOKIE_PUENTE = "capulmon_puente";

/**
 * Aviso tras un puente hacia un correo que ya tenía cuenta: nombres de las
 * empresas agregadas, para mostrarlos en /acceso/migrar. Va en cookie (y no
 * en el estado de la acción) porque abrir la sesión refresca la página y el
 * estado se perdería. No es secreto: sólo nombres de empresas propias.
 */
export const COOKIE_AVISO_MIGRACION = "capulmon_migracion";

/** Error de una regla de negocio dentro de una transacción: la deshace y se muestra tal cual. */
export class Regla extends Error {}

/** Rol de Shiny → rol en la base central. `sa` pasa a administrador de esa empresa (y se marca para revisar). */
export function rolDesdeShiny(rol: string): RolEmpresa | null {
  if (rol === "sa" || rol === "admin") return "admin";
  if (rol === "supervisor" || rol === "encuestador") return rol;
  return null;
}

// ── Entrar ──────────────────────────────────────────────────────────────

/**
 * Abre la sesión de una cuenta ya verificada y dice a dónde llevarla:
 * su única empresa, o el selector si tiene varias o es personal de ALZAK.
 * Devuelve null si no tiene ninguna empresa activa (no se abre sesión).
 */
export async function entrar(cuenta: CuentaIngreso): Promise<string | null> {
  // Sólo empresas que el portal sabe servir (las de src/tenants/config.ts).
  const empresas = (await empresasDeCuenta(cuenta.id)).filter((e) => empresaPorSlug(e.slug));
  if (!cuenta.rol_plataforma && !empresas.length) return null;

  const unica = !cuenta.rol_plataforma && empresas.length === 1 ? empresas[0] : null;
  await iniciarSesion(cuenta.id, unica?.id ?? null);
  await poolCentral().query("UPDATE usuarios SET ultimo_ingreso = NOW() WHERE id = ?", [cuenta.id]);
  if (!unica) return "/acceso/empresa";
  // Quien aún tiene una clave temporal (altas anteriores a las invitaciones) va a cambiarla.
  return cuenta.debe_cambiar_clave ? `/portal/${unica.slug}/perfil` : `/portal/${unica.slug}`;
}

// ── Invitaciones ────────────────────────────────────────────────────────

/**
 * Emite una invitación (anula las anteriores) y la "envía". Se llama DESPUÉS
 * de confirmar la transacción que creó la cuenta: si el correo falla, la
 * cuenta existe y se puede reenviar.
 */
export async function emitirInvitacion(usuarioId: number): Promise<{ local: boolean }> {
  const cuenta = await cuentaPorId(usuarioId);
  if (!cuenta) throw new Error("La cuenta no existe");
  const { token, hash } = nuevoToken();
  const p = poolCentral();
  await anularTokens(p, usuarioId, "invitar");
  await crearToken(p, { hash, tipo: "invitar", usuarioId, correo: cuenta.correo, minutos: HORAS_INVITACION * 60 });
  const empresas = (await empresasDeCuenta(usuarioId)).map((e) => e.nombre);
  const url = `${await urlBase()}/acceso/invitacion?token=${token}`;
  await enviarCorreo(correoInvitacion(cuenta.correo, cuenta.nombre, empresas, url, HORAS_INVITACION));
  return { local: correoLocal() };
}

// ── Recuperar contraseña ────────────────────────────────────────────────

/** Emite un enlace de recuperación (anula los anteriores) y lo "envía". */
export async function emitirRecuperacion(usuarioId: number, base?: string): Promise<{ local: boolean }> {
  const cuenta = await cuentaPorId(usuarioId);
  if (!cuenta || !cuenta.activo) return { local: correoLocal() };
  const { token, hash } = nuevoToken();
  const p = poolCentral();
  await anularTokens(p, usuarioId, "recuperar");
  await crearToken(p, { hash, tipo: "recuperar", usuarioId, correo: cuenta.correo, minutos: MINUTOS_RECUPERAR });
  const url = `${base ?? (await urlBase())}/acceso/restablecer?token=${token}`;
  await enviarCorreo(correoRecuperar(cuenta.correo, cuenta.nombre, url, MINUTOS_RECUPERAR));
  return { local: correoLocal() };
}

// ── Pendientes de migrar ────────────────────────────────────────────────

export type PendienteShiny = { usuario: string; nombre: string | null; rol: string };

/**
 * Usuarios de Shiny de una empresa que aún no tienen cuenta central
 * (`origen_shiny`). Lee la tabla `users` del cliente sin la columna `pwd`
 * (listarUsuarios ya la omite y oculta la cuenta genérica `sa`).
 */
export async function pendientesShiny(slug: string): Promise<PendienteShiny[]> {
  const empresa = empresaPorSlug(slug);
  if (!empresa) return [];
  const [usuarios, ya] = await Promise.all([listarUsuarios(empresa), migradosDeEsquema(empresa.esquema)]);
  return usuarios.filter((u) => !ya.has(u.usuario)).map((u: UsuarioEmpresa) => ({ usuario: u.usuario, nombre: u.nombre, rol: u.rol }));
}

export type ResultadoInvitarShiny = { nueva: boolean; invitada: boolean; local: boolean; correo: string };

/**
 * "Invitar por correo" a un usuario de Shiny pendiente: crea la cuenta (o usa
 * la que ya tiene ese correo), le da la membresía con el rol que tenía, lo
 * vincula en `origen_shiny` y le envía la invitación si aún no tiene clave.
 *
 * El rol y el nombre se vuelven a leer de Shiny aquí: nunca se confía en lo
 * que mande el formulario.
 */
export async function invitarDesdeShiny(e: {
  empresa: EmpresaFila;
  usuarioShiny: string;
  correo: string;
  actor: string;
}): Promise<ResultadoInvitarShiny> {
  const config = empresaPorSlug(e.empresa.slug);
  if (!config) throw new Regla("Esta empresa no está disponible en el portal.");
  const fila = (await listarUsuarios(config)).find((u) => u.usuario === e.usuarioShiny);
  if (!fila) throw new Regla("Ese usuario ya no existe en la aplicación anterior. Recargue la página.");
  const rol = rolDesdeShiny(fila.rol);
  if (!rol) throw new Regla(`El rol «${fila.rol}» de la aplicación anterior no se reconoce. Créelo a mano.`);
  const nombre = (fila.nombre || fila.usuario).slice(0, 120);

  const r = await conAuditoria(async (c) => {
    const [ya] = await c.query<mysql.RowDataPacket[]>(
      "SELECT usuario_id FROM origen_shiny WHERE esquema = ? AND usuario_shiny = ? FOR UPDATE",
      [config.esquema, fila.usuario],
    );
    if (ya.length) throw new Regla("Esta persona ya fue migrada. Recargue la página.");

    const existe = await cuentaPorCorreo(e.correo, c, true);
    let usuarioId: number;
    if (existe) {
      usuarioId = existe.id;
    } else {
      const [ins] = await c.query<mysql.ResultSetHeader>(
        "INSERT INTO usuarios (correo, nombre, clave_hash, clave_tipo, debe_cambiar_clave) VALUES (?, ?, NULL, NULL, 0)",
        [e.correo, nombre],
      );
      usuarioId = ins.insertId;
    }
    // Si ya pertenecía a la empresa se conserva el rol que tenga.
    await c.query("INSERT INTO membresias (usuario_id, empresa_id, rol) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE rol = rol", [
      usuarioId,
      e.empresa.id,
      rol,
    ]);
    await c.query("INSERT INTO origen_shiny (usuario_id, esquema, usuario_shiny, rol_shiny) VALUES (?, ?, ?, ?)", [
      usuarioId,
      config.esquema,
      fila.usuario,
      fila.rol,
    ]);
    if (fila.rol === "sa") {
      await insertarAuditoria(c, {
        actor: e.actor,
        accion: "usuario.revisar_rol",
        objeto_tipo: "usuario",
        objeto_id: usuarioId,
        resumen: `Revisar: ${fila.usuario} era sa en Shiny (${e.empresa.nombre}); quedó como administrador`,
        detalle: { empresa_id: e.empresa.id, usuario_shiny: fila.usuario },
      });
    }
    return {
      resultado: { usuarioId, nueva: !existe, tieneClave: Boolean(existe?.clave_hash) },
      evento: {
        actor: e.actor,
        accion: "usuario.invitar_desde_shiny",
        objeto_tipo: "usuario" as const,
        objeto_id: usuarioId,
        resumen: `Invitó a ${e.correo} (${fila.usuario} en Shiny) a ${e.empresa.nombre} como ${rol}`,
        detalle: { empresa_id: e.empresa.id, usuario_shiny: fila.usuario, rol_shiny: fila.rol, rol, cuenta_existente: Boolean(existe) },
      },
    };
  });

  if (r.tieneClave) return { nueva: false, invitada: false, local: correoLocal(), correo: e.correo };
  const { local } = await emitirInvitacion(r.usuarioId);
  return { nueva: r.nueva, invitada: true, local, correo: e.correo };
}

// ── Puente desde Shiny ──────────────────────────────────────────────────

/** Una empresa donde el usuario y la clave de Shiny fueron válidos. */
export type CoincidenciaPuente = {
  empresa_id: number;
  slug: string;
  empresa: string;
  esquema: string;
  usuario: string;
  rol: Rol;
  nombre: string;
};

export type DatosPuente = {
  coincidencias: CoincidenciaPuente[];
  /** La clave de Shiny ya en scrypt (se tenía en claro al validar). Se borra al usar el puente. */
  clave_hash?: string;
  /** Correo enmascarado de una cuenta ya migrada del mismo usuario en otra empresa. */
  sugerencia?: string | null;
};


// ── Enlaces de un solo uso ──────────────────────────────────────────────

/**
 * Token de recuperación o invitación vigente, con su cuenta activa. Lo usan
 * las páginas (para decidir qué mostrar) y las acciones (para volver a
 * comprobarlo). No vive en un archivo "use server": devuelve el hash de la
 * clave y no debe poder pedirse desde el navegador.
 */
export async function validarTokenCuenta(token: unknown, tipo: "recuperar" | "invitar") {
  if (!formatoToken(token)) return null;
  const fila = await tokenVigente(sha256(token), tipo);
  if (!fila?.usuario_id) return null;
  const cuenta = await cuentaPorId(fila.usuario_id);
  if (!cuenta?.activo) return null;
  return { fila, cuenta };
}
