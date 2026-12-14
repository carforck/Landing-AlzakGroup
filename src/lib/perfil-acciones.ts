"use server";

import { z } from "zod";
import { revocarSesionesDe } from "./ingreso-db";
import { cambiarClavePropia, type EstadoPerfil } from "./perfil";
import { leerCuenta, leerSesion } from "./sesion";

/**
 * Acción de "Mi perfil": cambiar la contraseña propia.
 *
 * Una server action se puede invocar a mano con cualquier cuerpo, así que
 * aquí se vuelve a leer la sesión y la persona sale SIEMPRE de ella (nunca de
 * un campo del formulario). El slug que llega sólo sirve para la sesión
 * simulada de desarrollo y se exige que coincida con la empresa de la sesión.
 * La existencia de la cuenta central y su membresía activa se comprueban en
 * `cambiarClavePropia`.
 *
 * Al cambiarla se revocan las DEMÁS sesiones de la persona (otros equipos):
 * quien conociera la clave vieja y tuviera una sesión abierta la pierde. La
 * de este navegador se conserva para no sacar a quien acaba de cambiarla.
 */
export async function cambiarMiClave(_prev: EstadoPerfil, datos: FormData): Promise<EstadoPerfil> {
  const slug = z.string().regex(/^[a-z0-9-]{1,40}$/).safeParse(datos.get("empresa"));
  if (!slug.success) return { ok: false, error: "Sesión no válida. Vuelva a ingresar." };
  const sesion = await leerSesion(slug.data);
  if (!sesion || sesion.empresa !== slug.data) return { ok: false, error: "Sesión no válida. Vuelva a ingresar." };
  if (!sesion.correo || sesion.usuarioId === null) {
    return { ok: false, error: "Esta sesión no corresponde a una cuenta de la plataforma." };
  }

  const r = await cambiarClavePropia(
    { slug: sesion.empresa, correo: sesion.correo, actor: `portal:${sesion.empresa}:${sesion.correo}` },
    { actual: datos.get("actual"), nueva: datos.get("nueva"), confirmar: datos.get("confirmar") },
  );
  if (r.ok) {
    const cuenta = await leerCuenta();
    const n = await revocarSesionesDe(sesion.usuarioId, cuenta?.sesionId ?? null).catch(() => 0);
    if (n > 0) r.mensaje = `${r.mensaje} ${n === 1 ? "Se cerró su otra sesión abierta." : `Se cerraron sus otras ${n} sesiones abiertas.`}`;
  }
  return r;
}
