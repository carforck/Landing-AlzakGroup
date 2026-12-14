import "server-only";
import { headers } from "next/headers";
import { poolCentral } from "./portal-central";

/**
 * Envío de correos del portal (códigos, recuperar contraseña, invitaciones).
 *
 * Tres modos, decididos aquí y en ningún otro sitio:
 *
 *  - local: cualquier entorno que no sea producción. NUNCA sale nada a
 *    internet: el mensaje completo se guarda en `correos_salientes` y se lee
 *    en /acceso/buzon-local (sólo en `next dev`).
 *  - resend: producción con CORREOS_ENVIO=1. Envío real por la API de Resend
 *    desde no-reply@alzak.com.co con RESEND_API_KEY. Se deja implementado pero
 *    no se ha probado contra la API: antes de activarlo hay que verificar el
 *    dominio en Resend (SPF/DKIM) y hacer un envío de prueba.
 *  - retenido: producción sin CORREOS_ENVIO=1. No se envía nada; queda el
 *    rastro (sin cuerpo) para saber que algo se intentó.
 *
 * Fuera del modo local el cuerpo NO se guarda: lleva enlaces de un solo uso y
 * una copia en la base los dejaría al alcance de quien la lea.
 */

export type TipoCorreo = "codigo_puente" | "recuperar" | "invitar";

export type Correo = {
  para: string;
  asunto: string;
  texto: string;
  html: string;
  tipo: TipoCorreo;
};

export type ResultadoCorreo = { modo: "local" } | { modo: "resend"; id: string | null } | { modo: "retenido" };

const REMITENTE = "CAPULMON · ALZAK <no-reply@alzak.com.co>";

/** Si los correos se quedan en el buzón local (para avisarlo en pantalla). */
export function correoLocal(): boolean {
  return process.env.NODE_ENV !== "production";
}

function envioReal(): boolean {
  return process.env.NODE_ENV === "production" && process.env.CORREOS_ENVIO === "1";
}

export async function enviarCorreo(c: Correo): Promise<ResultadoCorreo> {
  const p = poolCentral();
  const para = c.para.trim().toLowerCase();

  if (correoLocal()) {
    await p.query(
      "INSERT INTO correos_salientes (para, asunto, tipo, modo, estado, texto, html) VALUES (?, ?, ?, 'local', 'guardado', ?, ?)",
      [para, c.asunto.slice(0, 255), c.tipo, c.texto, c.html],
    );
    return { modo: "local" };
  }

  if (!envioReal()) {
    await p.query(
      "INSERT INTO correos_salientes (para, asunto, tipo, modo, estado) VALUES (?, ?, ?, 'retenido', 'guardado')",
      [para, c.asunto.slice(0, 255), c.tipo],
    );
    return { modo: "retenido" };
  }

  // Producción con envío activado. Sin la llave se falla visible, no en silencio.
  const llave = process.env.RESEND_API_KEY;
  let id: string | null = null;
  let error: string | null = null;
  if (!llave) {
    error = "Falta RESEND_API_KEY";
  } else {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: REMITENTE, to: [para], subject: c.asunto, text: c.texto, html: c.html }),
        signal: AbortSignal.timeout(10_000),
      });
      const cuerpo = (await r.json().catch(() => null)) as { id?: string; message?: string } | null;
      if (r.ok) id = cuerpo?.id ?? null;
      else error = `HTTP ${r.status}: ${cuerpo?.message ?? "sin detalle"}`;
    } catch (e) {
      error = e instanceof Error ? e.message : "Error de red";
    }
  }
  await p.query(
    "INSERT INTO correos_salientes (para, asunto, tipo, modo, estado, proveedor_id, error) VALUES (?, ?, ?, 'resend', ?, ?, ?)",
    [para, c.asunto.slice(0, 255), c.tipo, error ? "error" : "enviado", id, error?.slice(0, 500) ?? null],
  );
  if (error) throw new Error(`No se pudo enviar el correo: ${error}`);
  return { modo: "resend", id };
}

/**
 * Dirección base para los enlaces de los correos.
 *
 * En producción sale de SITIO_URL (o del dominio fijo), NUNCA de la cabecera
 * Host: si no, cualquiera podría pedir un "recuperar contraseña" con un Host
 * falso y el enlace de la víctima apuntaría a su servidor. En local se usa la
 * cabecera para que funcione igual en localhost que desde la IP de la red.
 */
export async function urlBase(): Promise<string> {
  if (process.env.NODE_ENV === "production") {
    return (process.env.SITIO_URL || "https://alzak.com.co").replace(/\/+$/, "");
  }
  const h = await headers();
  const host = h.get("host") || "localhost:3000";
  return `http://${host}`;
}

// ── Plantillas ──────────────────────────────────────────────────────────

function escapar(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** HTML sobrio y compatible con clientes de correo: tabla, estilos en línea, sin imágenes. */
function plantilla(titulo: string, parrafos: string[], boton?: { texto: string; url: string }, destacado?: string): string {
  const p = parrafos.map((t) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#1d1d1f">${escapar(t)}</p>`).join("");
  const b = boton
    ? `<p style="margin:22px 0"><a href="${escapar(boton.url)}" style="display:inline-block;background:#1e3a44;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-size:15px">${escapar(boton.texto)}</a></p>
       <p style="margin:0 0 14px;font-size:12px;color:#6e6e73">Si el botón no funciona, copie este enlace en el navegador:<br>${escapar(boton.url)}</p>`
    : "";
  const d = destacado
    ? `<p style="margin:18px 0;font-size:30px;letter-spacing:8px;font-weight:600;color:#1e3a44;font-family:monospace">${escapar(destacado)}</p>`
    : "";
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:14px"><tr><td style="padding:28px">
<p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#2a7085">Portal CAPULMON · ALZAK</p>
<h1 style="margin:0 0 18px;font-size:20px;color:#1d1d1f">${escapar(titulo)}</h1>
${p}${d}${b}
<p style="margin:22px 0 0;font-size:12px;color:#6e6e73">Si usted no pidió esto, ignore el mensaje: nada cambia en su cuenta.</p>
</td></tr></table></td></tr></table></body></html>`;
}

export function correoCodigoPuente(para: string, codigo: string, minutos: number): Correo {
  const asunto = `Su código de verificación: ${codigo}`;
  const intro = "Está pasando su cuenta del aplicativo CAPULMON al ingreso por correo.";
  const cierre = `Escriba este código en la pantalla de verificación. Vence en ${minutos} minutos.`;
  return {
    para,
    tipo: "codigo_puente",
    asunto,
    texto: `${intro}\n\nCódigo: ${codigo}\n\n${cierre}\n\nSi usted no pidió esto, ignore el mensaje.`,
    html: plantilla("Código de verificación", [intro, cierre], undefined, codigo),
  };
}

export function correoRecuperar(para: string, nombre: string, url: string, minutos: number): Correo {
  const intro = `Hola, ${nombre}. Recibimos una solicitud para restablecer su contraseña del portal CAPULMON.`;
  const cierre = `El enlace sirve una sola vez y vence en ${minutos} minutos. Al cambiarla se cerrarán sus sesiones abiertas.`;
  return {
    para,
    tipo: "recuperar",
    asunto: "Restablecer su contraseña del portal CAPULMON",
    texto: `${intro}\n\nAbra este enlace para elegir una contraseña nueva:\n${url}\n\n${cierre}\n\nSi usted no pidió esto, ignore el mensaje.`,
    html: plantilla("Restablecer contraseña", [intro, cierre], { texto: "Elegir contraseña nueva", url }),
  };
}

export function correoInvitacion(para: string, nombre: string, empresas: string[], url: string, horas: number): Correo {
  const donde = empresas.length ? empresas.join(", ") : "la plataforma";
  const intro = `Hola, ${nombre}. Le dieron acceso al portal CAPULMON de ${donde}.`;
  const paso = "Para activar su cuenta, abra el enlace y elija su contraseña. Después ingresará con este correo.";
  const cierre = `La invitación vence en ${horas} horas.`;
  return {
    para,
    tipo: "invitar",
    asunto: "Invitación al portal CAPULMON",
    texto: `${intro}\n\n${paso}\n${url}\n\n${cierre}`,
    html: plantilla("Invitación al portal", [intro, paso, cierre], { texto: "Activar mi cuenta", url }),
  };
}

// ── Buzón local (sólo `next dev`) ───────────────────────────────────────

export type CorreoLocal = { id: number; para: string; asunto: string; tipo: string; texto: string; creado: string };

/**
 * Últimos correos guardados en modo local. Doble cerrojo: la página
 * /acceso/buzon-local responde 404 fuera de desarrollo y esta función también
 * se niega, por si alguien la importara desde otro sitio.
 */
export async function correosLocales(limite = 40): Promise<CorreoLocal[]> {
  if (process.env.NODE_ENV !== "development") return [];
  const [filas] = await poolCentral().query<import("mysql2").RowDataPacket[]>(
    `SELECT id, para, asunto, tipo, texto, creado FROM correos_salientes
      WHERE modo = 'local' ORDER BY id DESC LIMIT ?`,
    [limite],
  );
  return filas.map((f) => ({ id: Number(f.id), para: f.para, asunto: f.asunto, tipo: f.tipo, texto: f.texto ?? "", creado: String(f.creado) }));
}
