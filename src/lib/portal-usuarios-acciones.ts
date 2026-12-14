"use server";

import type mysql from "mysql2/promise";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { puede } from "../tenants/config";
import { emitirInvitacion, emitirRecuperacion, invitarDesdeShiny, Regla as ReglaIngreso } from "./ingreso";
import {
  conAuditoria,
  esDuplicado,
  miembroParaPortal,
  obtenerEmpresaPorSlug,
  ROLES_EMPRESA,
  type EmpresaFila,
  type MiembroPortal,
} from "./portal-central";
import { ETIQUETA_ROL_EMPRESA, type RolEmpresa } from "./portal-roles";
import { leerSesion, type Sesion } from "./sesion";

/**
 * Gestión de las personas de UNA empresa desde su portal (/portal/<slug>/usuarios).
 *
 * Escribe sólo en la base central (alzak_portal), nunca en la base del
 * cliente. Cada acción vuelve a comprobar la sesión y el permiso, porque una
 * server action se puede invocar a mano con cualquier cuerpo: que el menú no
 * muestre la sección no basta.
 *
 * La empresa sale de la sesión. El slug que llega en el formulario sólo sirve
 * para la sesión simulada de desarrollo y se exige que coincida con ella.
 */

export type EstadoPortal = {
  ok: boolean;
  error: string | null;
  errores?: Record<string, string>;
  /** Se envió un correo (invitación o enlace). `local`: quedó en el buzón local de desarrollo. */
  correo?: { para: string; local: boolean };
  /** Texto de confirmación para mostrar tras un cambio correcto. */
  mensaje?: string;
};

type Contexto = { sesion: Sesion; empresa: EmpresaFila; actor: string };

const SIN_PERMISO: EstadoPortal = { ok: false, error: "No tiene permiso para gestionar usuarios en esta empresa." };

/** Sesión válida, de esta empresa y con permiso de usuarios; si no, null. */
async function contexto(datos: FormData): Promise<Contexto | null> {
  const slug = z.string().regex(/^[a-z0-9-]{1,40}$/).safeParse(datos.get("empresa"));
  if (!slug.success) return null;
  const sesion = await leerSesion(slug.data);
  if (!sesion || sesion.empresa !== slug.data || !puede(sesion.rol, "usuarios")) return null;
  const empresa = await obtenerEmpresaPorSlug(sesion.empresa);
  if (!empresa || !empresa.activa) return null;
  return { sesion, empresa, actor: `portal:${sesion.empresa}:${sesion.usuario}` };
}

/** Si el miembro es quien tiene la sesión (sólo con cuenta real: la sesión trae su correo). */
function esUnoMismo(s: Sesion, correo: string): boolean {
  return (s.correo ?? s.usuario).trim().toLowerCase() === correo.toLowerCase();
}

function errores(e: z.ZodError): Record<string, string> {
  const r: Record<string, string> = {};
  for (const i of e.issues) {
    const k = String(i.path[0] ?? "");
    r[k] ??= i.message;
  }
  return r;
}

const rotulo = (r: RolEmpresa) => ETIQUETA_ROL_EMPRESA[r].toLowerCase();

/** Error de una regla de negocio detectada dentro de la transacción: deshace y se muestra tal cual. */
class Regla extends Error {}

/**
 * Lanza `Regla` si quitar a `usuarioId` como administrador dejaría la empresa
 * sin ningún administrador activo. Se cuenta dentro de la transacción y con
 * FOR UPDATE para que dos cambios simultáneos no se salten la regla.
 */
async function exigirOtroAdmin(c: mysql.PoolConnection, empresaId: number, m: MiembroPortal) {
  if (m.rol !== "admin" || !m.activo) return;
  const [filas] = await c.query<mysql.RowDataPacket[]>(
    `SELECT m.usuario_id FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.empresa_id = ? AND m.rol = 'admin' AND u.activo = 1 AND m.usuario_id <> ?
      FOR UPDATE`,
    [empresaId, m.id],
  );
  if (!filas.length) {
    throw new Regla("Es el único administrador activo de la empresa. Asigne antes a otra persona como administrador.");
  }
}

function revalidar(slug: string) {
  revalidatePath(`/portal/${slug}/usuarios`);
}

// ── Agregar persona ─────────────────────────────────────────────────────

const EsquemaAlta = z.object({
  nombre: z.string().trim().min(2, "Escriba el nombre").max(120),
  correo: z.string().trim().toLowerCase().email("Correo no válido").max(190),
  rol: z.enum(ROLES_EMPRESA, { message: "Elija el rol" }),
});

export async function agregarPersona(_prev: EstadoPortal, datos: FormData): Promise<EstadoPortal> {
  const ctx = await contexto(datos);
  if (!ctx) return SIN_PERMISO;
  const leido = EsquemaAlta.safeParse({ nombre: datos.get("nombre"), correo: datos.get("correo"), rol: datos.get("rol") });
  if (!leido.success) return { ok: false, error: "Revise los campos marcados.", errores: errores(leido.error) };
  const p = leido.data;
  const { empresa, actor } = ctx;

  try {
    const r = await conAuditoria(async (c) => {
      const [existe] = await c.query<mysql.RowDataPacket[]>("SELECT id FROM usuarios WHERE correo = ? FOR UPDATE", [p.correo]);

      if (existe[0]) {
        // La persona ya tiene cuenta (en esta u otra empresa): sólo se le da acceso aquí.
        // No se toca su nombre ni su clave, que pueden ser de otra empresa.
        const id = Number(existe[0].id);
        const [ya] = await c.query<mysql.RowDataPacket[]>(
          "SELECT 1 FROM membresias WHERE usuario_id = ? AND empresa_id = ?",
          [id, empresa.id],
        );
        if (ya.length) throw new Regla("Esta persona ya tiene acceso a esta empresa. Cambie su rol en la lista.");
        await c.query("INSERT INTO membresias (usuario_id, empresa_id, rol) VALUES (?, ?, ?)", [id, empresa.id, p.rol]);
        return {
          resultado: { nueva: false, id },
          evento: {
            actor,
            accion: "membresia.asignar",
            objeto_tipo: "membresia" as const,
            objeto_id: empresa.id,
            resumen: `Dio acceso a ${p.correo} en ${empresa.nombre} como ${rotulo(p.rol)}`,
            detalle: { usuario_id: id, empresa_id: empresa.id, rol: p.rol, origen: "portal" },
          },
        };
      }

      // Sin clave: la elige la persona al aceptar la invitación (ya no hay claves temporales).
      const [ins] = await c.query<mysql.ResultSetHeader>(
        `INSERT INTO usuarios (correo, nombre, clave_hash, clave_tipo, debe_cambiar_clave)
         VALUES (?, ?, NULL, NULL, 0)`,
        [p.correo, p.nombre],
      );
      await c.query("INSERT INTO membresias (usuario_id, empresa_id, rol) VALUES (?, ?, ?)", [ins.insertId, empresa.id, p.rol]);
      return {
        resultado: { nueva: true, id: ins.insertId },
        evento: {
          actor,
          accion: "usuario.crear",
          objeto_tipo: "usuario" as const,
          objeto_id: ins.insertId,
          resumen: `Creó a ${p.correo} en ${empresa.nombre} como ${rotulo(p.rol)}`,
          detalle: { nombre: p.nombre, empresa_id: empresa.id, rol: p.rol, origen: "portal" },
        },
      };
    });
    revalidar(empresa.slug);
    if (r.nueva) {
      // El correo va después de confirmar la transacción: si falla, la persona existe y se puede reenviar.
      try {
        const { local } = await emitirInvitacion(r.id);
        return { ok: true, error: null, correo: { para: p.correo, local }, mensaje: `Invitación enviada a ${p.correo}.` };
      } catch {
        return { ok: true, error: null, mensaje: `${p.nombre} quedó creada, pero la invitación no se pudo enviar. Use «Reenviar invitación».` };
      }
    }
    return {
      ok: true,
      error: null,
      mensaje: "Se dio acceso a esta persona. Ya tenía cuenta en la plataforma, así que ingresa con su clave de siempre.",
    };
  } catch (err) {
    if (err instanceof Regla) return { ok: false, error: err.message, errores: { correo: "Ya tiene acceso" } };
    // Dos altas del mismo correo a la vez: la segunda choca con la clave única.
    if (esDuplicado(err)) return { ok: false, error: "Esta persona ya tiene acceso a esta empresa.", errores: { correo: "Ya tiene acceso" } };
    return { ok: false, error: "No se pudo guardar. Intente de nuevo." };
  }
}

// ── Acciones sobre un miembro ───────────────────────────────────────────

const Id = z.coerce.number().int().positive();

/** Contexto + el miembro, que debe pertenecer a la empresa de la sesión. */
async function contextoMiembro(datos: FormData): Promise<(Contexto & { m: MiembroPortal }) | EstadoPortal> {
  const ctx = await contexto(datos);
  if (!ctx) return SIN_PERMISO;
  const id = Id.safeParse(datos.get("usuario_id"));
  if (!id.success) return { ok: false, error: "Persona no válida." };
  const m = await miembroParaPortal(ctx.empresa.id, id.data);
  if (!m) return { ok: false, error: "Esta persona ya no tiene acceso a esta empresa. Recargue la página." };
  return { ...ctx, m };
}

const esEstado = (x: unknown): x is EstadoPortal => typeof x === "object" && x !== null && "ok" in x;

export async function cambiarRol(_prev: EstadoPortal, datos: FormData): Promise<EstadoPortal> {
  const r = await contextoMiembro(datos);
  if (esEstado(r)) return r;
  const { empresa, actor, sesion, m } = r;
  const rol = z.enum(ROLES_EMPRESA).safeParse(datos.get("rol"));
  if (!rol.success) return { ok: false, error: "Elija un rol válido." };
  if (rol.data === m.rol) return { ok: true, error: null };
  if (m.rol === "admin" && esUnoMismo(sesion, m.correo)) {
    return { ok: false, error: "No puede quitarse a sí mismo el rol de administrador. Pídaselo a otro administrador." };
  }
  try {
    await conAuditoria(async (c) => {
      await exigirOtroAdmin(c, empresa.id, m);
      await c.query("UPDATE membresias SET rol = ? WHERE usuario_id = ? AND empresa_id = ?", [rol.data, m.id, empresa.id]);
      return {
        resultado: null,
        evento: {
          actor,
          accion: "membresia.cambiar_rol",
          objeto_tipo: "membresia",
          objeto_id: empresa.id,
          resumen: `Cambió el rol de ${m.correo} en ${empresa.nombre} a ${rotulo(rol.data)}`,
          detalle: { usuario_id: m.id, empresa_id: empresa.id, antes: m.rol, despues: rol.data, origen: "portal" },
        },
      };
    });
  } catch (err) {
    if (err instanceof Regla) return { ok: false, error: err.message };
    return { ok: false, error: "No se pudo cambiar el rol. Intente de nuevo." };
  }
  revalidar(empresa.slug);
  return { ok: true, error: null, mensaje: `Ahora es ${rotulo(rol.data)}.` };
}

export async function quitarAcceso(_prev: EstadoPortal, datos: FormData): Promise<EstadoPortal> {
  const r = await contextoMiembro(datos);
  if (esEstado(r)) return r;
  const { empresa, actor, sesion, m } = r;
  if (esUnoMismo(sesion, m.correo)) return { ok: false, error: "No puede quitarse el acceso a sí mismo." };
  try {
    await conAuditoria(async (c) => {
      await exigirOtroAdmin(c, empresa.id, m);
      // Sólo la membresía: la cuenta sigue viva porque puede pertenecer a otras empresas.
      await c.query("DELETE FROM membresias WHERE usuario_id = ? AND empresa_id = ?", [m.id, empresa.id]);
      return {
        resultado: null,
        evento: {
          actor,
          accion: "membresia.quitar",
          objeto_tipo: "membresia",
          objeto_id: empresa.id,
          resumen: `Quitó a ${m.correo} de ${empresa.nombre}`,
          detalle: { usuario_id: m.id, empresa_id: empresa.id, rol: m.rol, origen: "portal" },
        },
      };
    });
  } catch (err) {
    if (err instanceof Regla) return { ok: false, error: err.message };
    return { ok: false, error: "No se pudo quitar el acceso. Intente de nuevo." };
  }
  revalidar(empresa.slug);
  return { ok: true, error: null, mensaje: "Acceso quitado." };
}

const SOLO_ALZAK =
  "Esta persona también tiene acceso a otras empresas o es personal de ALZAK. Pida el cambio a soporte de ALZAK.";

/**
 * "Enviar enlace para restablecer": ya no se genera una clave que el
 * administrador vea y dicte; la persona recibe un enlace de un solo uso en
 * su correo. Sólo si la persona pertenece únicamente a esta empresa (regla de
 * `gestionable`): su clave es global y le toca a ALZAK si tiene otras.
 */
export async function restablecerClavePortal(_prev: EstadoPortal, datos: FormData): Promise<EstadoPortal> {
  const r = await contextoMiembro(datos);
  if (esEstado(r)) return r;
  const { empresa, actor, m } = r;
  if (!m.gestionable) return { ok: false, error: SOLO_ALZAK };
  if (!m.activo) return { ok: false, error: "La cuenta está inactiva." };
  if (!m.tiene_clave) return { ok: false, error: "Aún no activó su cuenta: use «Reenviar invitación»." };
  try {
    const { local } = await emitirRecuperacion(m.id);
    await conAuditoria(async () => ({
      resultado: null,
      evento: {
        actor,
        accion: "usuario.enviar_enlace_restablecer",
        objeto_tipo: "usuario",
        objeto_id: m.id,
        resumen: `Envió a ${m.correo} un enlace para restablecer la clave desde ${empresa.nombre}`,
        detalle: { empresa_id: empresa.id, origen: "portal" },
      },
    }));
    return { ok: true, error: null, correo: { para: m.correo, local }, mensaje: `Enlace enviado a ${m.correo}. Vence en 30 minutos.` };
  } catch {
    return { ok: false, error: "No se pudo enviar el enlace. Intente de nuevo." };
  }
}

/** Reenvía la invitación a quien aún no eligió su contraseña. Anula la anterior. */
export async function reenviarInvitacionPortal(_prev: EstadoPortal, datos: FormData): Promise<EstadoPortal> {
  const r = await contextoMiembro(datos);
  if (esEstado(r)) return r;
  const { empresa, actor, m } = r;
  if (!m.activo) return { ok: false, error: "La cuenta está inactiva." };
  if (m.tiene_clave) return { ok: false, error: "Esta persona ya activó su cuenta." };
  try {
    const { local } = await emitirInvitacion(m.id);
    await conAuditoria(async () => ({
      resultado: null,
      evento: {
        actor,
        accion: "usuario.reenviar_invitacion",
        objeto_tipo: "usuario",
        objeto_id: m.id,
        resumen: `Reenvió la invitación a ${m.correo} desde ${empresa.nombre}`,
        detalle: { empresa_id: empresa.id, origen: "portal" },
      },
    }));
    return { ok: true, error: null, correo: { para: m.correo, local }, mensaje: `Invitación reenviada a ${m.correo}.` };
  } catch {
    return { ok: false, error: "No se pudo reenviar la invitación. Intente de nuevo." };
  }
}

// ── Pendientes de migrar (usuarios de Shiny) ────────────────────────────

/**
 * "Invitar por correo" a un usuario de Shiny de ESTA empresa que aún no pasó
 * a la plataforma. La empresa sale de la sesión; el usuario de Shiny se busca
 * de nuevo en su base (solo lectura) y su rol sale de allí, no del formulario.
 */
export async function invitarPendientePortal(_prev: EstadoPortal, datos: FormData): Promise<EstadoPortal> {
  const ctx = await contexto(datos);
  if (!ctx) return SIN_PERMISO;
  const leido = z
    .object({
      usuario_shiny: z.string().min(1).max(100),
      correo: z.string().trim().toLowerCase().email("Correo no válido").max(190),
    })
    .safeParse({ usuario_shiny: datos.get("usuario_shiny"), correo: datos.get("correo") });
  if (!leido.success) return { ok: false, error: "Revise el correo.", errores: errores(leido.error) };
  try {
    const r = await invitarDesdeShiny({
      empresa: ctx.empresa,
      usuarioShiny: leido.data.usuario_shiny,
      correo: leido.data.correo,
      actor: ctx.actor,
    });
    revalidar(ctx.empresa.slug);
    if (!r.invitada) {
      return { ok: true, error: null, mensaje: `${r.correo} ya tenía cuenta: se le dio acceso y entra con su contraseña de siempre.` };
    }
    return { ok: true, error: null, correo: { para: r.correo, local: r.local }, mensaje: `Invitación enviada a ${r.correo}.` };
  } catch (err) {
    if (err instanceof ReglaIngreso) return { ok: false, error: err.message };
    return { ok: false, error: "No se pudo invitar. Intente de nuevo." };
  }
}

export async function editarNombre(_prev: EstadoPortal, datos: FormData): Promise<EstadoPortal> {
  const r = await contextoMiembro(datos);
  if (esEstado(r)) return r;
  const { empresa, actor, m } = r;
  if (!m.gestionable) return { ok: false, error: SOLO_ALZAK };
  const nombre = z.string().trim().min(2, "Escriba el nombre").max(120).safeParse(datos.get("nombre"));
  if (!nombre.success) return { ok: false, error: "Revise el nombre.", errores: errores(nombre.error) };
  if (nombre.data === m.nombre) return { ok: true, error: null };
  try {
    await conAuditoria(async (c) => {
      await c.query("UPDATE usuarios SET nombre = ? WHERE id = ?", [nombre.data, m.id]);
      return {
        resultado: null,
        evento: {
          actor,
          accion: "usuario.editar",
          objeto_tipo: "usuario",
          objeto_id: m.id,
          resumen: `Editó a ${m.correo}: nombre`,
          detalle: { nombre: { antes: m.nombre, despues: nombre.data }, empresa_id: empresa.id, origen: "portal" },
        },
      };
    });
  } catch {
    return { ok: false, error: "No se pudo guardar. Intente de nuevo." };
  }
  revalidar(empresa.slug);
  return { ok: true, error: null, mensaje: "Nombre actualizado." };
}
