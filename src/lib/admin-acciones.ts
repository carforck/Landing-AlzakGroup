"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { emitirInvitacion, emitirRecuperacion, invitarDesdeShiny, Regla } from "./ingreso";
import {
  conAuditoria,
  esDuplicado,
  obtenerEmpresa,
  obtenerUsuario,
  registrarEvento,
  ROLES_EMPRESA,
  ROLES_PLATAFORMA,
} from "./portal-central";
import { ETIQUETA_ROL_EMPRESA } from "./portal-roles";

/** Nombres legibles de los campos, para el resumen de la auditoría. */
const NOMBRE_CAMPO: Record<string, string> = {
  nombre: "nombre",
  slug: "ruta",
  esquema: "esquema",
  columna_usuario: "columna de usuario",
  usuarios_con_ficha: "ficha de usuarios",
  geografia: "geografía",
  edad_min: "edad mínima",
  escritura: "escritura",
  prueba: "prueba",
  color_primario: "color primario",
  color_profundo: "color profundo",
  color_acento: "color de acento",
  color_suave: "color suave",
  correo: "correo",
  rol_plataforma: "rol en ALZAK",
};
const listaCampos = (c: Record<string, unknown>) => Object.keys(c).map((k) => NOMBRE_CAMPO[k] ?? k).join(", ");
const rol = (r: keyof typeof ETIQUETA_ROL_EMPRESA) => ETIQUETA_ROL_EMPRESA[r].toLowerCase();

/**
 * Acciones del panel /admin sobre la base central.
 *
 * El proxy ya exige la clave de /admin antes de llegar aquí; aun así cada
 * acción valida todo lo que recibe con zod, porque una server action se puede
 * invocar con cualquier cuerpo.
 *
 * Las altas ya no generan una clave temporal que el administrador vea y
 * dicte: la persona recibe una invitación en su correo y elige su clave.
 */

export type Estado = {
  ok: boolean;
  error: string | null;
  errores?: Record<string, string>;
  /** Se envió un correo (invitación o enlace). `local`: quedó en el buzón local de desarrollo. */
  correo?: { para: string; local: boolean };
  mensaje?: string;
  id?: number;
};

/**
 * Quién hace el cambio. Mientras /admin use la clave del navegador, es el
 * usuario de esa clave; cuando entre por el login central será la persona.
 */
async function actor(): Promise<string> {
  const h = (await headers()).get("authorization") ?? "";
  if (h.startsWith("Basic ")) {
    try {
      const [u] = Buffer.from(h.slice(6), "base64").toString().split(":");
      if (u) return `admin:${u}`;
    } catch {
      // cae al genérico
    }
  }
  return process.env.NODE_ENV === "development" ? "admin:local" : "admin";
}

function errores(e: z.ZodError): Record<string, string> {
  const r: Record<string, string> = {};
  for (const i of e.issues) {
    const k = String(i.path[0] ?? "");
    r[k] ??= i.message;
  }
  return r;
}

const bool = z.preprocess((v) => v === "on" || v === "1" || v === "true", z.boolean());
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Color en formato #RRGGBB");

// ── Empresas ────────────────────────────────────────────────────────────

const EsquemaEmpresa = z.object({
  id: z.coerce.number().int().positive().optional(),
  nombre: z.string().trim().min(2, "Escriba el nombre").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/, "Solo minúsculas, números y guiones (será la ruta /portal/…)"),
  esquema: z.string().trim().regex(/^[A-Za-z0-9_]{1,64}$/, "Nombre de esquema MySQL: letras, números y _"),
  columna_usuario: z.enum(["usuario", "username"]),
  usuarios_con_ficha: bool,
  geografia: bool,
  edad_min: z.coerce.number().int().min(18, "Mínimo 18").max(80, "Máximo 80"),
  escritura: bool,
  prueba: bool,
  color_primario: color,
  color_profundo: color,
  color_acento: color,
  color_suave: color,
});

const CAMPOS_EMPRESA = [
  "nombre",
  "slug",
  "esquema",
  "columna_usuario",
  "usuarios_con_ficha",
  "geografia",
  "edad_min",
  "escritura",
  "prueba",
  "color_primario",
  "color_profundo",
  "color_acento",
  "color_suave",
] as const;

export async function guardarEmpresa(_prev: Estado, datos: FormData): Promise<Estado> {
  const leido = EsquemaEmpresa.safeParse(Object.fromEntries(datos));
  if (!leido.success) return { ok: false, error: "Revise los campos marcados.", errores: errores(leido.error) };
  const { id, ...e } = leido.data;
  const quien = await actor();

  let nuevoId: number | undefined;
  try {
    if (id) {
      const antes = await obtenerEmpresa(id);
      if (!antes) return { ok: false, error: "La empresa ya no existe." };
      const cambios = Object.fromEntries(
        CAMPOS_EMPRESA.filter((k) => antes[k] !== e[k]).map((k) => [k, { antes: antes[k], despues: e[k] }]),
      );
      if (!Object.keys(cambios).length) return { ok: true, error: null, id };
      await conAuditoria(async (c) => {
        await c.query(`UPDATE empresas SET ${CAMPOS_EMPRESA.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, [
          ...CAMPOS_EMPRESA.map((k) => e[k]),
          id,
        ]);
        return {
          resultado: null,
          evento: {
            actor: quien,
            accion: "empresa.editar",
            objeto_tipo: "empresa",
            objeto_id: id,
            resumen: `Editó ${e.nombre}: ${listaCampos(cambios)}`,
            detalle: cambios,
          },
        };
      });
    } else {
      nuevoId = await conAuditoria(async (c) => {
        const [r] = await c.query<import("mysql2").ResultSetHeader>(
          `INSERT INTO empresas (${CAMPOS_EMPRESA.join(", ")}) VALUES (${CAMPOS_EMPRESA.map(() => "?").join(", ")})`,
          CAMPOS_EMPRESA.map((k) => e[k]),
        );
        return {
          resultado: r.insertId,
          evento: {
            actor: quien,
            accion: "empresa.crear",
            objeto_tipo: "empresa",
            objeto_id: r.insertId,
            resumen: `Creó la empresa ${e.nombre} (${e.slug})`,
            detalle: e,
          },
        };
      });
    }
  } catch (err) {
    if (esDuplicado(err)) return { ok: false, error: "Ya hay una empresa con esa ruta.", errores: { slug: "Ya está en uso" } };
    return { ok: false, error: "No se pudo guardar. Intente de nuevo." };
  }

  revalidatePath("/admin/empresas");
  if (nuevoId) redirect(`/admin/empresas/${nuevoId}?creada=1`);
  revalidatePath(`/admin/empresas/${id}`);
  return { ok: true, error: null, id };
}

export async function cambiarEstadoEmpresa(datos: FormData): Promise<void> {
  const id = z.coerce.number().int().positive().parse(datos.get("id"));
  const activa = datos.get("activa") === "1";
  const e = await obtenerEmpresa(id);
  if (!e || e.activa === activa) return;
  const quien = await actor();
  await conAuditoria(async (c) => {
    await c.query("UPDATE empresas SET activa = ? WHERE id = ?", [activa, id]);
    return {
      resultado: null,
      evento: {
        actor: quien,
        accion: activa ? "empresa.activar" : "empresa.desactivar",
        objeto_tipo: "empresa",
        objeto_id: id,
        resumen: `${activa ? "Activó" : "Desactivó"} ${e.nombre}`,
      },
    };
  });
  revalidatePath("/admin/empresas");
  revalidatePath(`/admin/empresas/${id}`);
}

// ── Usuarios ────────────────────────────────────────────────────────────

const EsquemaUsuario = z.object({
  id: z.coerce.number().int().positive().optional(),
  nombre: z.string().trim().min(2, "Escriba el nombre").max(120),
  correo: z.string().trim().toLowerCase().email("Correo no válido").max(190),
  rol_plataforma: z.preprocess((v) => (v === "" || v == null ? null : v), z.enum(ROLES_PLATAFORMA).nullable()),
  // Sólo al crear: primera empresa y rol, para que nadie quede suelto.
  empresa_id: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().positive().optional()),
  rol: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(ROLES_EMPRESA).optional()),
});

export async function guardarUsuario(_prev: Estado, datos: FormData): Promise<Estado> {
  const leido = EsquemaUsuario.safeParse(Object.fromEntries(datos));
  if (!leido.success) return { ok: false, error: "Revise los campos marcados.", errores: errores(leido.error) };
  const u = leido.data;
  const quien = await actor();

  try {
    if (u.id) {
      const antes = await obtenerUsuario(u.id);
      if (!antes) return { ok: false, error: "El usuario ya no existe." };
      const campos = ["nombre", "correo", "rol_plataforma"] as const;
      const cambios = Object.fromEntries(
        campos.filter((k) => antes[k] !== u[k]).map((k) => [k, { antes: antes[k], despues: u[k] }]),
      );
      if (!Object.keys(cambios).length) return { ok: true, error: null, id: u.id };
      await conAuditoria(async (c) => {
        await c.query("UPDATE usuarios SET nombre = ?, correo = ?, rol_plataforma = ? WHERE id = ?", [
          u.nombre,
          u.correo,
          u.rol_plataforma,
          u.id,
        ]);
        return {
          resultado: null,
          evento: {
            actor: quien,
            accion: "usuario.editar",
            objeto_tipo: "usuario",
            objeto_id: u.id!,
            resumen: `Editó a ${u.correo}: ${listaCampos(cambios)}`,
            detalle: cambios,
          },
        };
      });
      revalidatePath("/admin/usuarios");
      revalidatePath(`/admin/usuarios/${u.id}`);
      return { ok: true, error: null, id: u.id };
    }

    // Alta: o tiene rol de plataforma, o entra con una empresa y su rol.
    if (!u.rol_plataforma && (!u.empresa_id || !u.rol)) {
      return {
        ok: false,
        error: "Asigne una empresa y un rol, o un rol de ALZAK.",
        errores: { ...(u.empresa_id ? {} : { empresa_id: "Elija la empresa" }), ...(u.rol ? {} : { rol: "Elija el rol" }) },
      };
    }
    const id = await conAuditoria(async (c) => {
      // Sin clave: la elige la persona al aceptar la invitación.
      const [r] = await c.query<import("mysql2").ResultSetHeader>(
        `INSERT INTO usuarios (correo, nombre, clave_hash, clave_tipo, debe_cambiar_clave, rol_plataforma)
         VALUES (?, ?, NULL, NULL, 0, ?)`,
        [u.correo, u.nombre, u.rol_plataforma],
      );
      if (u.empresa_id && u.rol) {
        await c.query("INSERT INTO membresias (usuario_id, empresa_id, rol) VALUES (?, ?, ?)", [r.insertId, u.empresa_id, u.rol]);
      }
      return {
        resultado: r.insertId,
        evento: {
          actor: quien,
          accion: "usuario.crear",
          objeto_tipo: "usuario",
          objeto_id: r.insertId,
          resumen: `Creó a ${u.correo}`,
          detalle: { nombre: u.nombre, rol_plataforma: u.rol_plataforma, empresa_id: u.empresa_id ?? null, rol: u.rol ?? null },
        },
      };
    });
    revalidatePath("/admin/usuarios");
    // El correo va después de confirmar la transacción: si falla, la cuenta existe y se puede reenviar.
    try {
      const { local } = await emitirInvitacion(id);
      return { ok: true, error: null, id, correo: { para: u.correo, local }, mensaje: `Invitación enviada a ${u.correo}.` };
    } catch {
      return { ok: true, error: null, id, mensaje: "La cuenta quedó creada, pero la invitación no se pudo enviar. Reenvíela desde su ficha." };
    }
  } catch (err) {
    if (esDuplicado(err)) return { ok: false, error: "Ya existe un usuario con ese correo.", errores: { correo: "Ya está registrado" } };
    if ((err as { code?: string })?.code === "ER_NO_REFERENCED_ROW_2") return { ok: false, error: "La empresa elegida no existe." };
    return { ok: false, error: "No se pudo guardar. Intente de nuevo." };
  }
}

/** "Enviar enlace para restablecer": la persona recibe en su correo un enlace de un solo uso (30 min). */
export async function restablecerClave(_prev: Estado, datos: FormData): Promise<Estado> {
  const id = z.coerce.number().int().positive().safeParse(datos.get("id"));
  if (!id.success) return { ok: false, error: "Usuario no válido." };
  const u = await obtenerUsuario(id.data);
  if (!u) return { ok: false, error: "El usuario ya no existe." };
  if (!u.activo) return { ok: false, error: "La cuenta está inactiva: reactívela antes." };
  const quien = await actor();
  try {
    const { local } = await emitirRecuperacion(u.id);
    await registrarEvento({
      actor: quien,
      accion: "usuario.enviar_enlace_restablecer",
      objeto_tipo: "usuario",
      objeto_id: u.id,
      resumen: `Envió a ${u.correo} un enlace para restablecer la clave`,
    });
    return { ok: true, error: null, id: u.id, correo: { para: u.correo, local }, mensaje: `Enlace enviado a ${u.correo}. Vence en 30 minutos.` };
  } catch {
    return { ok: false, error: "No se pudo enviar el enlace. Intente de nuevo." };
  }
}

/** Reenvía la invitación a quien aún no eligió su contraseña (anula la anterior). */
export async function reenviarInvitacion(_prev: Estado, datos: FormData): Promise<Estado> {
  const id = z.coerce.number().int().positive().safeParse(datos.get("id"));
  if (!id.success) return { ok: false, error: "Usuario no válido." };
  const u = await obtenerUsuario(id.data);
  if (!u) return { ok: false, error: "El usuario ya no existe." };
  if (!u.activo) return { ok: false, error: "La cuenta está inactiva: reactívela antes." };
  if (u.tiene_clave) return { ok: false, error: "Ya activó su cuenta. Si olvidó la clave, envíele un enlace para restablecerla." };
  const quien = await actor();
  try {
    const { local } = await emitirInvitacion(u.id);
    await registrarEvento({
      actor: quien,
      accion: "usuario.reenviar_invitacion",
      objeto_tipo: "usuario",
      objeto_id: u.id,
      resumen: `Reenvió la invitación a ${u.correo}`,
    });
    revalidatePath(`/admin/usuarios/${u.id}`);
    return { ok: true, error: null, id: u.id, correo: { para: u.correo, local }, mensaje: `Invitación reenviada a ${u.correo}.` };
  } catch {
    return { ok: false, error: "No se pudo reenviar la invitación. Intente de nuevo." };
  }
}

/**
 * "Invitar por correo" a un usuario de Shiny pendiente de cualquier empresa
 * (panel de ALZAK). El rol y el nombre se vuelven a leer de Shiny.
 */
export async function invitarPendienteAdmin(_prev: Estado, datos: FormData): Promise<Estado> {
  const leido = z
    .object({
      empresa_id: z.coerce.number().int().positive(),
      usuario_shiny: z.string().min(1).max(100),
      correo: z.string().trim().toLowerCase().email("Correo no válido").max(190),
    })
    .safeParse(Object.fromEntries(datos));
  if (!leido.success) return { ok: false, error: "Revise el correo.", errores: errores(leido.error) };
  const empresa = await obtenerEmpresa(leido.data.empresa_id);
  if (!empresa || !empresa.activa) return { ok: false, error: "La empresa no existe o está inactiva." };
  try {
    const r = await invitarDesdeShiny({
      empresa,
      usuarioShiny: leido.data.usuario_shiny,
      correo: leido.data.correo,
      actor: await actor(),
    });
    revalidatePath("/admin/usuarios/pendientes");
    revalidatePath("/admin/usuarios");
    if (!r.invitada) return { ok: true, error: null, mensaje: `${r.correo} ya tenía cuenta: se le dio acceso y entra con su contraseña de siempre.` };
    return { ok: true, error: null, correo: { para: r.correo, local: r.local }, mensaje: `Invitación enviada a ${r.correo}.` };
  } catch (err) {
    if (err instanceof Regla) return { ok: false, error: err.message };
    if (esDuplicado(err)) return { ok: false, error: "Esa persona ya fue migrada. Recargue la página." };
    return { ok: false, error: "No se pudo invitar. Intente de nuevo." };
  }
}

export async function cambiarEstadoUsuario(datos: FormData): Promise<void> {
  const id = z.coerce.number().int().positive().parse(datos.get("id"));
  const activo = datos.get("activo") === "1";
  const u = await obtenerUsuario(id);
  if (!u || u.activo === activo) return;
  const quien = await actor();
  await conAuditoria(async (c) => {
    await c.query("UPDATE usuarios SET activo = ? WHERE id = ?", [activo, id]);
    return {
      resultado: null,
      evento: {
        actor: quien,
        accion: activo ? "usuario.activar" : "usuario.desactivar",
        objeto_tipo: "usuario",
        objeto_id: id,
        resumen: `${activo ? "Reactivó" : "Desactivó"} a ${u.correo}`,
      },
    };
  });
  revalidatePath("/admin/usuarios");
  revalidatePath(`/admin/usuarios/${id}`);
}

// ── Membresías ──────────────────────────────────────────────────────────

const EsquemaMembresia = z.object({
  usuario_id: z.coerce.number().int().positive(),
  empresa_id: z.coerce.number().int().positive({ message: "Elija la empresa" }),
  rol: z.enum(ROLES_EMPRESA, { message: "Elija el rol" }),
});

export async function asignarMembresia(_prev: Estado, datos: FormData): Promise<Estado> {
  const leido = EsquemaMembresia.safeParse(Object.fromEntries(datos));
  if (!leido.success) return { ok: false, error: "Elija la empresa y el rol.", errores: errores(leido.error) };
  const m = leido.data;
  const [u, e] = await Promise.all([obtenerUsuario(m.usuario_id), obtenerEmpresa(m.empresa_id)]);
  if (!u || !e) return { ok: false, error: "El usuario o la empresa ya no existen." };
  const quien = await actor();
  try {
    await conAuditoria(async (c) => {
      await c.query("INSERT INTO membresias (usuario_id, empresa_id, rol) VALUES (?, ?, ?)", [m.usuario_id, m.empresa_id, m.rol]);
      return {
        resultado: null,
        evento: {
          actor: quien,
          accion: "membresia.asignar",
          objeto_tipo: "membresia",
          objeto_id: m.empresa_id,
          resumen: `Asignó a ${u.correo} en ${e.nombre} como ${rol(m.rol)}`,
          detalle: m,
        },
      };
    });
  } catch (err) {
    if (esDuplicado(err)) return { ok: false, error: `Ya pertenece a ${e.nombre}. Cambie su rol en la lista.` };
    return { ok: false, error: "No se pudo asignar. Intente de nuevo." };
  }
  revalidatePath(`/admin/usuarios/${m.usuario_id}`);
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/empresas");
  return { ok: true, error: null };
}

export async function cambiarRolMembresia(datos: FormData): Promise<void> {
  const m = EsquemaMembresia.parse(Object.fromEntries(datos));
  const [u, e] = await Promise.all([obtenerUsuario(m.usuario_id), obtenerEmpresa(m.empresa_id)]);
  if (!u || !e) return;
  const quien = await actor();
  await conAuditoria(async (c) => {
    const [r] = await c.query<import("mysql2").ResultSetHeader>(
      "UPDATE membresias SET rol = ? WHERE usuario_id = ? AND empresa_id = ?",
      [m.rol, m.usuario_id, m.empresa_id],
    );
    return {
      resultado: r.affectedRows,
      evento: {
        actor: quien,
        accion: "membresia.cambiar_rol",
        objeto_tipo: "membresia",
        objeto_id: m.empresa_id,
        resumen: `Cambió el rol de ${u.correo} en ${e.nombre} a ${rol(m.rol)}`,
        detalle: m,
      },
    };
  });
  revalidatePath(`/admin/usuarios/${m.usuario_id}`);
  revalidatePath("/admin/usuarios");
}

export async function quitarMembresia(datos: FormData): Promise<void> {
  const m = EsquemaMembresia.omit({ rol: true }).parse(Object.fromEntries(datos));
  const [u, e] = await Promise.all([obtenerUsuario(m.usuario_id), obtenerEmpresa(m.empresa_id)]);
  if (!u || !e) return;
  const quien = await actor();
  await conAuditoria(async (c) => {
    await c.query("DELETE FROM membresias WHERE usuario_id = ? AND empresa_id = ?", [m.usuario_id, m.empresa_id]);
    return {
      resultado: null,
      evento: {
        actor: quien,
        accion: "membresia.quitar",
        objeto_tipo: "membresia",
        objeto_id: m.empresa_id,
        resumen: `Quitó a ${u.correo} de ${e.nombre}`,
        detalle: m,
      },
    };
  });
  revalidatePath(`/admin/usuarios/${m.usuario_id}`);
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/empresas");
}
