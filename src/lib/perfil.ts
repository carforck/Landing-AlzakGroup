import "server-only";
import { z } from "zod";
import { hashClave, verificarClaveSegunTipo } from "./claves";
import { conAuditoria, cuentaPropia } from "./portal-central";

/**
 * Cambio de la contraseña propia desde "Mi perfil".
 *
 * Separado de la server action (src/lib/perfil-acciones.ts) para que la regla
 * se pueda probar sin una sesión real: la acción resuelve QUIÉN es la persona
 * a partir de la cookie y aquí sólo se decide si el cambio procede. Por eso
 * esto no lleva "use server": no debe poder invocarse desde el navegador con
 * un correo inventado.
 */

export type EstadoPerfil = {
  ok: boolean;
  error: string | null;
  errores?: Record<string, string>;
  mensaje?: string;
};

export const MIN_CLAVE = 10;

const Esquema = z
  .object({
    actual: z.string().min(1, "Escriba su contraseña actual").max(200),
    nueva: z.string().min(MIN_CLAVE, `Use al menos ${MIN_CLAVE} caracteres`).max(200, "Demasiado larga"),
    confirmar: z.string().max(200),
  })
  .superRefine((d, ctx) => {
    if (d.nueva && d.nueva === d.actual) {
      ctx.addIssue({ code: "custom", path: ["nueva"], message: "Debe ser distinta de la actual" });
    }
    if (d.confirmar !== d.nueva) {
      ctx.addIssue({ code: "custom", path: ["confirmar"], message: "No coincide con la nueva" });
    }
  });

// Respuesta única cuando la actual no coincide o la cuenta no está: no se
// distingue un caso del otro para no confirmar qué cuentas existen.
const NO_COINCIDE = "La contraseña actual no es correcta.";

/**
 * Freno de intentos en memoria, como en /acceso: quien deja la sesión abierta
 * en un equipo compartido no debería permitir que otro adivine su clave
 * probando aquí sin límite. Vive en la instancia; es un freno, no una garantía.
 */
const fallos = new Map<number, { n: number; desde: number }>();
const VENTANA_MS = 15 * 60 * 1000;
const MAX_FALLOS = 5;

function bloqueado(id: number): boolean {
  const f = fallos.get(id);
  if (!f) return false;
  if (Date.now() - f.desde > VENTANA_MS) {
    fallos.delete(id);
    return false;
  }
  return f.n >= MAX_FALLOS;
}

function anotarFallo(id: number) {
  const f = fallos.get(id);
  if (!f || Date.now() - f.desde > VENTANA_MS) fallos.set(id, { n: 1, desde: Date.now() });
  else f.n++;
}

function errores(e: z.ZodError): Record<string, string> {
  const r: Record<string, string> = {};
  for (const i of e.issues) {
    const k = String(i.path[0] ?? "");
    r[k] ??= i.message;
  }
  return r;
}

/** Error de regla detectado dentro de la transacción: deshace y se muestra tal cual. */
class Regla extends Error {}

export async function cambiarClavePropia(
  quien: { slug: string; correo: string; actor: string },
  campos: { actual: unknown; nueva: unknown; confirmar: unknown },
): Promise<EstadoPerfil> {
  const leido = Esquema.safeParse(campos);
  if (!leido.success) return { ok: false, error: "Revise los campos marcados.", errores: errores(leido.error) };
  const { actual, nueva } = leido.data;

  let cuenta;
  try {
    cuenta = await cuentaPropia(quien.slug, quien.correo);
  } catch {
    return { ok: false, error: "No se pudo consultar su cuenta. Intente de nuevo en unos minutos." };
  }
  if (!cuenta) return { ok: false, error: "Su cuenta no permite cambiar la contraseña desde aquí. Pídalo a soporte de ALZAK." };
  if (bloqueado(cuenta.id)) {
    return { ok: false, error: "Demasiados intentos fallidos. Espere unos minutos e intente de nuevo." };
  }

  let valida = false;
  try {
    valida = await verificarClaveSegunTipo(actual, cuenta.claveHash, cuenta.claveTipo);
  } catch {
    // Hash mal formado en la base: se trata como clave que no coincide.
    valida = false;
  }
  if (!valida) {
    anotarFallo(cuenta.id);
    return { ok: false, error: NO_COINCIDE, errores: { actual: "No coincide" } };
  }
  fallos.delete(cuenta.id);

  // scrypt tarda: se calcula antes de abrir la transacción para no retener filas bloqueadas.
  const hash = await hashClave(nueva);
  const verificado = cuenta.claveHash;

  try {
    await conAuditoria(async (c) => {
      // Se vuelve a leer con bloqueo: si entre la verificación y este punto le
      // quitaron el acceso, lo desactivaron o alguien cambió la clave, no se pisa.
      const ahora = await cuentaPropia(quien.slug, quien.correo, c, true);
      if (!ahora || ahora.id !== cuenta.id) throw new Regla("Su acceso a esta empresa cambió. Recargue la página.");
      if (ahora.claveHash !== verificado) throw new Regla("Su contraseña acaba de cambiar. Recargue la página.");
      await c.query(
        "UPDATE usuarios SET clave_hash = ?, clave_tipo = 'scrypt', debe_cambiar_clave = 0 WHERE id = ?",
        [hash, cuenta.id],
      );
      return {
        resultado: null,
        evento: {
          actor: quien.actor,
          accion: "usuario.cambiar_clave_propia",
          objeto_tipo: "usuario",
          objeto_id: cuenta.id,
          resumen: `${cuenta.correo} cambió su contraseña desde ${cuenta.empresaNombre}`,
          // Nunca la clave ni su hash: sólo de qué tipo venía, para seguir la migración.
          detalle: { empresa_id: cuenta.empresaId, antes: cuenta.claveTipo, origen: "portal" },
        },
      };
    });
  } catch (err) {
    if (err instanceof Regla) return { ok: false, error: err.message };
    return { ok: false, error: "No se pudo cambiar la contraseña. Intente de nuevo." };
  }

  return { ok: true, error: null, mensaje: "Contraseña actualizada. Úsela la próxima vez que ingrese." };
}
