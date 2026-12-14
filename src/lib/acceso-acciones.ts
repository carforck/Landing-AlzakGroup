"use server";

import type mysql from "mysql2/promise";
import { cookies } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hashClave, verificarClaveSegunTipo } from "./claves";
import { correoCodigoPuente, correoLocal, enviarCorreo, urlBase } from "./correo";
import {
  COOKIE_AVISO_MIGRACION,
  COOKIE_PUENTE,
  emitirRecuperacion,
  entrar,
  MAX_INTENTOS_CODIGO,
  MIN_CLAVE,
  MINUTOS_CODIGO,
  Regla,
  rolDesdeShiny,
  validarTokenCuenta,
  type DatosPuente,
} from "./ingreso";
import {
  anularTokens,
  codigoDelPuente,
  codigosEmitidos,
  crearToken,
  cuentaPorCorreo,
  cuentaPorId,
  formatoToken,
  hashCodigo,
  intentosRecientes,
  marcarUsado,
  mismosHash,
  nuevoCodigo,
  registrarIntento,
  revocarSesionesDe,
  sha256,
  tokenVigente,
  type TokenFila,
} from "./ingreso-db";
import { conAuditoria, insertarAuditoria, poolCentral } from "./portal-central";
import { ipCliente } from "./sesion";

/**
 * Acciones de las pantallas de /acceso que no son el login: puente desde
 * Shiny, recuperar y restablecer la contraseña, aceptar una invitación.
 *
 * Cada una vuelve a validar todo con zod y a leer el token de la base: una
 * server action se puede invocar a mano con cualquier cuerpo. Next protege
 * las server actions contra CSRF (sólo POST y Origin igual al Host).
 */

function errores(e: z.ZodError): Record<string, string> {
  const r: Record<string, string> = {};
  for (const i of e.issues) {
    const k = String(i.path[0] ?? "");
    r[k] ??= i.message;
  }
  return r;
}

const Correo = z.string().trim().toLowerCase().email("Escriba un correo válido").max(190);

/** Contraseña nueva: mínimo, confirmación. La comparación con la anterior se hace aparte (necesita el hash). */
const ClaveNueva = z
  .object({
    nueva: z.string().min(MIN_CLAVE, `Use al menos ${MIN_CLAVE} caracteres`).max(200, "Demasiado larga"),
    confirmar: z.string().max(200),
  })
  .superRefine((d, ctx) => {
    if (d.confirmar !== d.nueva) ctx.addIssue({ code: "custom", path: ["confirmar"], message: "No coincide con la nueva" });
  });

const Autoriza = z.literal("on", { message: "Debe autorizar el tratamiento de sus datos para continuar" });

// ── Puente desde Shiny ──────────────────────────────────────────────────

export type EstadoPuente = {
  paso: "correo" | "codigo";
  error: string | null;
  errores?: Record<string, string>;
  correo?: string;
  /** El correo se quedó en el buzón local (desarrollo). */
  local?: boolean;
};

/** Puente vigente de la cookie, con su token en claro (llave del HMAC del código). */
async function puenteActual(c?: mysql.PoolConnection, bloquear = false): Promise<{ token: string; fila: TokenFila } | null> {
  const token = (await cookies()).get(COOKIE_PUENTE)?.value;
  if (!formatoToken(token)) return null;
  const fila = await tokenVigente(sha256(token), "puente", c, bloquear);
  return fila ? { token, fila } : null;
}

const VENCIDO: EstadoPuente = {
  paso: "correo",
  error: "Su verificación venció. Vuelva a ingresar con su usuario y contraseña de siempre.",
};

/** Máximo de códigos por puente y de envíos al mismo correo en una hora: evita usar esto para inundar un buzón. */
const MAX_CODIGOS_PUENTE = 5;
const MAX_ENVIOS_CORREO_H = 5;

export async function enviarCodigoPuente(_prev: EstadoPuente, datos: FormData): Promise<EstadoPuente> {
  const leido = z.object({ correo: Correo, autoriza: Autoriza }).safeParse({ correo: datos.get("correo"), autoriza: datos.get("autoriza") });
  if (!leido.success) return { paso: "correo", error: "Revise los campos marcados.", errores: errores(leido.error) };
  const { correo } = leido.data;

  const puente = await puenteActual();
  if (!puente) return VENCIDO;

  if ((await codigosEmitidos(puente.fila.id)) >= MAX_CODIGOS_PUENTE || (await intentosRecientes(`codigo:${correo}`, "envio", 60)) >= MAX_ENVIOS_CORREO_H) {
    return { paso: "correo", error: "Pidió demasiados códigos. Espere una hora o vuelva a ingresar más tarde.", correo };
  }

  const codigo = nuevoCodigo();
  const p = poolCentral();
  // Un código nuevo anula el anterior: sólo vale el último que llegó.
  await p.query(
    "UPDATE tokens SET usado_en = NOW() WHERE tipo = 'verificar_correo' AND usado_en IS NULL AND JSON_EXTRACT(datos, '$.puente_id') = ?",
    [puente.fila.id],
  );
  await crearToken(p, {
    hash: hashCodigo(codigo, puente.token),
    tipo: "verificar_correo",
    correo,
    // La autorización de datos queda con fecha: es la prueba del consentimiento (Ley 1581).
    datos: { puente_id: puente.fila.id, autoriza_datos_en: new Date().toISOString() },
    minutos: MINUTOS_CODIGO,
  });
  await registrarIntento(`codigo:${correo}`, "envio", false);
  try {
    await enviarCorreo(correoCodigoPuente(correo, codigo, MINUTOS_CODIGO));
  } catch {
    return { paso: "correo", error: "No se pudo enviar el código. Intente de nuevo en unos minutos.", correo };
  }
  return { paso: "codigo", error: null, correo, local: correoLocal() };
}

export async function confirmarCodigoPuente(prev: EstadoPuente, datos: FormData): Promise<EstadoPuente> {
  const base = { paso: "codigo" as const, correo: prev.correo, local: prev.local };
  const codigo = z.string().trim().regex(/^\d{6}$/, "El código tiene 6 dígitos").safeParse(datos.get("codigo"));
  if (!codigo.success) return { ...base, error: "Revise el código.", errores: { codigo: "El código tiene 6 dígitos" } };

  const puente = await puenteActual();
  if (!puente) return VENCIDO;
  const vigente = await codigoDelPuente(puente.fila.id);
  if (!vigente) return { paso: "correo", error: "El código venció o se agotaron los intentos. Pida uno nuevo.", correo: prev.correo };

  if (!mismosHash(hashCodigo(codigo.data, puente.token), vigente.hash)) {
    const usados = vigente.intentos + 1;
    // Al quinto fallo el código se quema: hay que pedir otro (y hay un máximo de códigos por puente).
    await poolCentral().query(
      `UPDATE tokens SET intentos = intentos + 1${usados >= MAX_INTENTOS_CODIGO ? ", usado_en = NOW()" : ""} WHERE id = ?`,
      [vigente.id],
    );
    if (usados >= MAX_INTENTOS_CODIGO) {
      return { paso: "correo", error: "Demasiados intentos con ese código. Pida uno nuevo.", correo: prev.correo };
    }
    const quedan = MAX_INTENTOS_CODIGO - usados;
    return { ...base, error: `El código no es correcto. Le ${quedan === 1 ? "queda 1 intento" : `quedan ${quedan} intentos`}.`, errores: { codigo: "No coincide" } };
  }

  const datosPuente = puente.fila.datos as DatosPuente | null;
  if (!datosPuente?.coincidencias?.length || !datosPuente.clave_hash) return VENCIDO;
  const correo = vigente.correo;
  const ip = await ipCliente();

  let r: { usuarioId: number; existente: boolean; empresas: string[] };
  try {
    r = await conAuditoria(async (c) => {
      // Todo se vuelve a leer con bloqueo: dos pestañas confirmando a la vez no migran dos veces.
      const p = await tokenVigente(sha256(puente.token), "puente", c, true);
      const [cod] = await c.query<mysql.RowDataPacket[]>("SELECT id FROM tokens WHERE id = ? AND usado_en IS NULL AND expira > NOW() FOR UPDATE", [vigente.id]);
      if (!p || !cod.length) throw new Regla("Su verificación ya se usó o venció. Vuelva a ingresar.");

      const existe = await cuentaPorCorreo(correo, c, true);
      if (existe && !existe.activo) throw new Regla("La cuenta de ese correo está desactivada. Escriba al administrador de su empresa.");
      let usuarioId: number;
      if (existe) {
        usuarioId = existe.id;
        await c.query("UPDATE usuarios SET correo_verificado_en = COALESCE(correo_verificado_en, NOW()) WHERE id = ?", [usuarioId]);
      } else {
        const primera = datosPuente.coincidencias[0];
        const [ins] = await c.query<mysql.ResultSetHeader>(
          `INSERT INTO usuarios (correo, correo_verificado_en, nombre, clave_hash, clave_tipo, debe_cambiar_clave)
           VALUES (?, NOW(), ?, ?, 'scrypt', 0)`,
          [correo, (primera.nombre || primera.usuario).slice(0, 120), datosPuente.clave_hash],
        );
        usuarioId = ins.insertId;
      }

      const empresas: string[] = [];
      for (const k of datosPuente.coincidencias) {
        const rol = rolDesdeShiny(k.rol);
        if (!rol) continue;
        const [ya] = await c.query<mysql.RowDataPacket[]>(
          "SELECT usuario_id FROM origen_shiny WHERE esquema = ? AND usuario_shiny = ? FOR UPDATE",
          [k.esquema, k.usuario],
        );
        // Migrada entre tanto (otra pestaña o una invitación): se respeta la que ya existe.
        if (ya.length) continue;
        // Si ya pertenecía a esa empresa se conserva su rol central.
        await c.query("INSERT INTO membresias (usuario_id, empresa_id, rol) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE rol = rol", [
          usuarioId,
          k.empresa_id,
          rol,
        ]);
        await c.query("INSERT INTO origen_shiny (usuario_id, esquema, usuario_shiny, rol_shiny) VALUES (?, ?, ?, ?)", [
          usuarioId,
          k.esquema,
          k.usuario,
          k.rol,
        ]);
        empresas.push(k.empresa);
        if (k.rol === "sa") {
          // No se da rol de plataforma automáticamente: queda como admin de esa empresa y se marca para revisión.
          await insertarAuditoria(c, {
            actor: correo,
            accion: "usuario.revisar_rol",
            objeto_tipo: "usuario",
            objeto_id: usuarioId,
            resumen: `Revisar: ${k.usuario} era sa en Shiny (${k.empresa}); quedó como administrador`,
            detalle: { empresa_id: k.empresa_id, usuario_shiny: k.usuario },
          });
        }
      }
      if (!empresas.length) throw new Regla("Su cuenta ya fue migrada. Ingrese con su correo.");

      await marcarUsado(c, p.id);
      await marcarUsado(c, vigente.id);
      // El hash de la clave ya no hace falta en el token.
      await c.query("UPDATE tokens SET datos = JSON_REMOVE(datos, '$.clave_hash') WHERE id = ?", [p.id]);
      return {
        resultado: { usuarioId, existente: Boolean(existe), empresas },
        evento: {
          actor: correo,
          accion: "usuario.migrar_shiny",
          objeto_tipo: "usuario" as const,
          objeto_id: usuarioId,
          resumen: `${datosPuente.coincidencias[0].usuario} (Shiny) pasó a ${correo}: ${empresas.join(", ")}`,
          detalle: {
            empresas: datosPuente.coincidencias.map((k) => ({ empresa_id: k.empresa_id, usuario_shiny: k.usuario, rol_shiny: k.rol })),
            cuenta_existente: Boolean(existe),
            ip,
          },
        },
      };
    });
  } catch (err) {
    if (err instanceof Regla) return { paso: "correo", error: err.message, correo };
    return { ...base, error: "No se pudo completar el cambio. Intente de nuevo." };
  }

  (await cookies()).delete({ name: COOKIE_PUENTE, path: "/acceso" });
  const cuenta = await cuentaPorId(r.usuarioId);
  const destino = cuenta ? await entrar(cuenta) : null;
  if (!destino) return { paso: "correo", error: "Su cuenta no tiene empresas activas. Escriba al administrador de su empresa." };

  if (r.existente) {
    // La misma persona ya tenía cuenta (otra empresa): se le avisa en /acceso/migrar que conserva su contraseña central.
    (await cookies()).set(COOKIE_AVISO_MIGRACION, JSON.stringify(r.empresas), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/acceso",
      maxAge: 300,
    });
    redirect("/acceso/migrar");
  }
  redirect(destino);
}

// ── Recuperar contraseña ────────────────────────────────────────────────

export type EstadoRecuperar = { ok: boolean; error: string | null; errores?: Record<string, string>; local?: boolean };

export async function pedirRecuperacion(_prev: EstadoRecuperar, datos: FormData): Promise<EstadoRecuperar> {
  const leido = z.object({ correo: Correo }).safeParse({ correo: datos.get("correo") });
  if (!leido.success) return { ok: false, error: "Revise el correo.", errores: errores(leido.error) };
  const { correo } = leido.data;
  const ip = await ipCliente();
  const base = await urlBase();

  /*
   * La respuesta es la misma exista o no la cuenta, y el trabajo (buscar,
   * crear el token, enviar) se hace después de responder (`after`), para que
   * el tiempo de respuesta tampoco delate si el correo está registrado.
   */
  after(async () => {
    try {
      const [porCorreo, porIp] = await Promise.all([
        intentosRecientes(`recuperar:${correo}`, "envio", 60),
        ip ? intentosRecientes(`recuperar-ip:${ip}`, "envio", 15) : 0,
      ]);
      // Tope silencioso: 3 enlaces por correo y hora, 10 por IP cada 15 minutos.
      if (porCorreo >= 3 || porIp >= 10) return;
      await Promise.all([
        registrarIntento(`recuperar:${correo}`, "envio", false),
        ip ? registrarIntento(`recuperar-ip:${ip}`, "envio", false) : null,
      ]);
      const cuenta = await cuentaPorCorreo(correo);
      if (!cuenta || !cuenta.activo) return;
      await emitirRecuperacion(cuenta.id, base);
      await insertarAuditoria(poolCentral(), {
        actor: `recuperar:${ip ?? "sin-ip"}`,
        accion: "usuario.pedir_recuperacion",
        objeto_tipo: "usuario",
        objeto_id: cuenta.id,
        resumen: `Se envió un enlace para restablecer la clave de ${cuenta.correo}`,
        detalle: { ip },
      });
    } catch (e) {
      console.error("[recuperar] no se pudo emitir el enlace:", e instanceof Error ? e.message : e);
    }
  });
  return { ok: true, error: null, local: correoLocal() };
}

export type EstadoClave = { ok: boolean; error: string | null; errores?: Record<string, string> };

const ENLACE_INVALIDO = "El enlace no es válido, ya se usó o venció. Pida uno nuevo.";

export async function restablecerConToken(_prev: EstadoClave, datos: FormData): Promise<EstadoClave> {
  const token = datos.get("token");
  const leido = ClaveNueva.safeParse({ nueva: datos.get("nueva"), confirmar: datos.get("confirmar") });
  if (!leido.success) return { ok: false, error: "Revise los campos marcados.", errores: errores(leido.error) };
  const v = await validarTokenCuenta(token, "recuperar");
  if (!v) return { ok: false, error: ENLACE_INVALIDO };

  // No igual a la anterior (si tenía).
  if (v.cuenta.clave_hash && (await verificarClaveSegunTipo(leido.data.nueva, v.cuenta.clave_hash, v.cuenta.clave_tipo).catch(() => false))) {
    return { ok: false, error: "Revise los campos marcados.", errores: { nueva: "Debe ser distinta de la anterior" } };
  }
  const hash = await hashClave(leido.data.nueva);
  const ip = await ipCliente();

  try {
    await conAuditoria(async (c) => {
      const t = await tokenVigente(sha256(token as string), "recuperar", c, true);
      if (!t || t.usuario_id !== v.cuenta.id) throw new Regla(ENLACE_INVALIDO);
      await c.query(
        `UPDATE usuarios SET clave_hash = ?, clave_tipo = 'scrypt', debe_cambiar_clave = 0,
                correo_verificado_en = COALESCE(correo_verificado_en, NOW())
          WHERE id = ? AND activo = 1`,
        [hash, v.cuenta.id],
      );
      await marcarUsado(c, t.id);
      await anularTokens(c, v.cuenta.id, "recuperar");
      // Quien tuviera la clave vieja pierde sus sesiones abiertas.
      const n = await revocarSesionesDe(v.cuenta.id, null, c);
      return {
        resultado: null,
        evento: {
          actor: v.cuenta.correo,
          accion: "usuario.restablecer_clave_enlace",
          objeto_tipo: "usuario" as const,
          objeto_id: v.cuenta.id,
          resumen: `${v.cuenta.correo} restableció su contraseña con el enlace (${n} sesiones cerradas)`,
          detalle: { sesiones_revocadas: n, ip },
        },
      };
    });
  } catch (err) {
    if (err instanceof Regla) return { ok: false, error: err.message };
    return { ok: false, error: "No se pudo cambiar la contraseña. Intente de nuevo." };
  }
  redirect("/acceso?aviso=clave-restablecida");
}

// ── Invitación ──────────────────────────────────────────────────────────

export async function aceptarInvitacion(_prev: EstadoClave, datos: FormData): Promise<EstadoClave> {
  const token = datos.get("token");
  const leido = z
    .object({ nombre: z.string().trim().min(2, "Escriba su nombre").max(120), autoriza: Autoriza })
    .and(ClaveNueva)
    .safeParse({
      nombre: datos.get("nombre"),
      autoriza: datos.get("autoriza"),
      nueva: datos.get("nueva"),
      confirmar: datos.get("confirmar"),
    });
  if (!leido.success) return { ok: false, error: "Revise los campos marcados.", errores: errores(leido.error) };
  const v = await validarTokenCuenta(token, "invitar");
  if (!v) return { ok: false, error: "La invitación no es válida, ya se usó o venció. Pida al administrador que se la reenvíe." };

  const hash = await hashClave(leido.data.nueva);
  const ip = await ipCliente();
  try {
    await conAuditoria(async (c) => {
      const t = await tokenVigente(sha256(token as string), "invitar", c, true);
      if (!t || t.usuario_id !== v.cuenta.id) throw new Regla("La invitación ya se usó o venció.");
      await c.query(
        `UPDATE usuarios SET nombre = ?, clave_hash = ?, clave_tipo = 'scrypt', debe_cambiar_clave = 0,
                correo_verificado_en = COALESCE(correo_verificado_en, NOW())
          WHERE id = ? AND activo = 1`,
        [leido.data.nombre, hash, v.cuenta.id],
      );
      await marcarUsado(c, t.id);
      await anularTokens(c, v.cuenta.id, "invitar");
      await revocarSesionesDe(v.cuenta.id, null, c);
      return {
        resultado: null,
        evento: {
          actor: v.cuenta.correo,
          accion: "usuario.aceptar_invitacion",
          objeto_tipo: "usuario" as const,
          objeto_id: v.cuenta.id,
          resumen: `${v.cuenta.correo} aceptó la invitación y creó su contraseña`,
          // Constancia de la autorización de tratamiento de datos (Ley 1581).
          detalle: { autoriza_datos: true, ip },
        },
      };
    });
  } catch (err) {
    if (err instanceof Regla) return { ok: false, error: err.message };
    return { ok: false, error: "No se pudo activar la cuenta. Intente de nuevo." };
  }

  const cuenta = await cuentaPorId(v.cuenta.id);
  const destino = cuenta ? await entrar(cuenta) : null;
  if (!destino) return { ok: false, error: "Su cuenta quedó activa, pero aún no tiene una empresa asignada. Escriba al administrador." };
  redirect(destino);
}
