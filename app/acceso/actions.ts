"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hashClave, verificarClave, verificarClaveSegunTipo } from "../../src/lib/claves";
import { COOKIE_PUENTE, entrar, MINUTOS_PUENTE, type DatosPuente } from "../../src/lib/ingreso";
import {
  crearToken,
  cuentaPorCorreo,
  empresasActivas,
  empresasDeCuenta,
  enmascararCorreo,
  intentosRecientes,
  limpiarFallos,
  migradas,
  nuevoToken,
  registrarIntento,
  revocarSesionesDe,
} from "../../src/lib/ingreso-db";
import { validarCredencial } from "../../src/lib/portal-db";
import { faltaConfiguracionCentral, obtenerEmpresaPorSlug, poolCentral, registrarEvento } from "../../src/lib/portal-central";
import {
  cambiarEmpresaActiva,
  cerrarSesion,
  claveCompartidaValida,
  COOKIE_EQUIPO,
  ipCliente,
  leerCuenta,
  opcionesCookieEquipo,
  sellarEquipo,
} from "../../src/lib/sesion";
import { empresaPorSlug } from "../../src/tenants/config";

export type EstadoIngreso = { error: string | null; usuario: string };

const Esquema = z.object({
  usuario: z.string().trim().min(1).max(190),
  clave: z.string().min(1).max(200),
});

/*
 * Límite de intentos persistente (tabla intentos_ingreso), compartido entre
 * instancias: 5 fallos por cuenta tecleada en 15 minutos y 30 por IP. El
 * mensaje es el mismo exista o no la cuenta.
 */
const VENTANA_MIN = 15;
const MAX_FALLOS_CUENTA = 5;
const MAX_FALLOS_IP = 30;

const MENSAJE_GENERICO = "El usuario o la contraseña no son correctos.";
const MENSAJE_BLOQUEO = "Demasiados intentos. Espere 15 minutos o escriba a soporte.";
const MENSAJE_SERVICIO = "El servicio no está disponible en este momento. Intente de nuevo en unos minutos.";

/*
 * Hash scrypt de una clave cualquiera, para gastar el mismo tiempo cuando el
 * correo no existe: si no, la respuesta rápida delataría qué correos tienen cuenta.
 */
let hashSenuelo: Promise<string> | null = null;
const senuelo = () => (hashSenuelo ??= hashClave("clave-de-relleno-para-igualar-tiempos"));

type Fallo = { via: "correo" | "shiny"; motivo: string; usuarioId?: number | null; pista?: string };

async function fallar(llave: string, ip: string | null, f: Fallo, usuario: string): Promise<EstadoIngreso> {
  await Promise.all([
    registrarIntento(llave, "cuenta", false),
    ip ? registrarIntento(ip, "ip", false) : null,
    // Nunca lo tecleado si no corresponde a una cuenta: podría ser una contraseña escrita en el campo equivocado.
    registrarEvento({
      actor: `ingreso:${ip ?? "sin-ip"}`,
      accion: "ingreso.fallido",
      objeto_tipo: "usuario",
      objeto_id: f.usuarioId ?? null,
      resumen: `Ingreso fallido (${f.via})${f.pista ? ` de ${f.pista}` : ""}`,
      detalle: { via: f.via, motivo: f.motivo, ip },
    }),
  ]).catch(() => {});
  return { error: MENSAJE_GENERICO, usuario };
}

export async function ingresar(_prev: EstadoIngreso, datos: FormData): Promise<EstadoIngreso> {
  const leido = Esquema.safeParse({ usuario: datos.get("usuario"), clave: datos.get("clave") });
  const usuario = String(datos.get("usuario") ?? "").slice(0, 190);
  if (!leido.success) return { error: "Escriba su correo o usuario y su contraseña.", usuario };
  const { clave } = leido.data;
  const identificador = leido.data.usuario;

  // Clave compartida del equipo interno (a retirar): no depende de la base central.
  if (claveCompartidaValida(identificador, clave)) {
    const { valor, maxAge } = sellarEquipo();
    (await cookies()).set(COOKIE_EQUIPO, valor, opcionesCookieEquipo(maxAge));
    redirect("/portal");
  }

  if (faltaConfiguracionCentral().length) return { error: MENSAJE_SERVICIO, usuario };

  const ip = await ipCliente();
  const esCorreo = identificador.includes("@");
  // Los correos se guardan en minúsculas; el usuario de Shiny distingue mayúsculas.
  const llave = esCorreo ? identificador.toLowerCase() : `shiny:${identificador}`;

  try {
    const [porCuenta, porIp] = await Promise.all([
      intentosRecientes(llave, "cuenta", VENTANA_MIN),
      ip ? intentosRecientes(ip, "ip", VENTANA_MIN) : 0,
    ]);
    if (porCuenta >= MAX_FALLOS_CUENTA || porIp >= MAX_FALLOS_IP) return { error: MENSAJE_BLOQUEO, usuario };
  } catch {
    return { error: MENSAJE_SERVICIO, usuario };
  }

  const destino = esCorreo
    ? await ingresoConCorreo(identificador.toLowerCase(), clave, llave, ip, usuario)
    : await ingresoConShiny(identificador, clave, llave, ip, usuario);
  if (typeof destino !== "string") return destino;
  redirect(destino);
}

/** Cuenta central: correo y clave (scrypt, o el sha256 heredado que se rehace aquí). */
async function ingresoConCorreo(
  correo: string,
  clave: string,
  llave: string,
  ip: string | null,
  usuario: string,
): Promise<string | EstadoIngreso> {
  let cuenta;
  try {
    cuenta = await cuentaPorCorreo(correo);
  } catch {
    return { error: MENSAJE_SERVICIO, usuario };
  }

  let valida = false;
  if (cuenta?.clave_hash) {
    try {
      valida = await verificarClaveSegunTipo(clave, cuenta.clave_hash, cuenta.clave_tipo);
    } catch {
      valida = false;
    }
  } else {
    await verificarClave(clave, await senuelo()).catch(() => false);
  }

  if (!cuenta || !valida) {
    return fallar(llave, ip, { via: "correo", motivo: cuenta ? "clave" : "sin_cuenta", usuarioId: cuenta?.id, pista: cuenta ? cuenta.correo : enmascararCorreo(correo) }, usuario);
  }
  // Cuenta inactiva: el mismo mensaje genérico, aunque la clave sea correcta.
  if (!cuenta.activo) return fallar(llave, ip, { via: "correo", motivo: "inactiva", usuarioId: cuenta.id, pista: cuenta.correo }, usuario);

  // Clave heredada de Shiny (sha256 sin sal): se rehace en scrypt ahora que se tiene en claro.
  if (cuenta.clave_tipo === "sha256_heredado") {
    const hash = await hashClave(clave);
    await poolCentral().query("UPDATE usuarios SET clave_hash = ?, clave_tipo = 'scrypt' WHERE id = ?", [hash, cuenta.id]);
  }

  const destino = await entrar(cuenta);
  if (!destino) {
    await registrarIntento(llave, "cuenta", false).catch(() => {});
    return { error: "Su cuenta no tiene ninguna empresa activa asignada. Escriba al administrador de su empresa.", usuario };
  }
  await Promise.all([
    limpiarFallos(llave),
    registrarEvento({
      actor: cuenta.correo,
      accion: "ingreso.exitoso",
      objeto_tipo: "usuario",
      objeto_id: cuenta.id,
      resumen: `${cuenta.correo} ingresó`,
      detalle: { via: "correo", ip },
    }),
  ]).catch(() => {});
  return destino;
}

/**
 * Usuario de Shiny. Si ya está migrado, se le dice con qué correo entrar; si
 * no, se abre el puente: un token de corta duración (en cookie httpOnly y,
 * en la base, sólo su hash) que lleva a /acceso/migrar.
 */
async function ingresoConShiny(
  identificador: string,
  clave: string,
  llave: string,
  ip: string | null,
  usuario: string,
): Promise<string | EstadoIngreso> {
  let coincidencias;
  try {
    coincidencias = await validarCredencial(identificador, clave);
  } catch {
    return { error: MENSAJE_SERVICIO, usuario };
  }
  if (!coincidencias.length) return fallar(llave, ip, { via: "shiny", motivo: "clave" }, usuario);

  // Empresas activas en la base central; las que no estén registradas o activas no cuentan.
  const centrales = await Promise.all(coincidencias.map((c) => obtenerEmpresaPorSlug(c.empresa.slug).catch(() => null)));
  const validas = coincidencias
    .map((c, i) => ({ c, fila: centrales[i] }))
    .filter((x): x is { c: (typeof coincidencias)[number]; fila: NonNullable<typeof x.fila> } => Boolean(x.fila?.activa));
  if (!validas.length) return fallar(llave, ip, { via: "shiny", motivo: "empresa_inactiva" }, usuario);

  const ya = await migradas(validas.map((v) => ({ esquema: v.c.empresa.esquema, usuario: v.c.usuario })));
  const pendientes = validas.filter((v) => !ya.some((m) => m.esquema === v.c.empresa.esquema && m.usuario === v.c.usuario));

  if (!pendientes.length) {
    // Clave correcta, pero la cuenta ya pasó a correo: el usuario viejo deja de servir.
    await limpiarFallos(llave).catch(() => {});
    return {
      error: `Su cuenta ya usa correo: entre con ${enmascararCorreo(ya[0].correo)}. Si aún no creó su contraseña, use la invitación que le llegó o «¿Olvidó su contraseña?».`,
      usuario: "",
    };
  }

  const { token, hash } = nuevoToken();
  const datos: DatosPuente = {
    coincidencias: pendientes.map(({ c, fila }) => ({
      empresa_id: fila.id,
      slug: c.empresa.slug,
      empresa: fila.nombre,
      esquema: c.empresa.esquema,
      usuario: c.usuario,
      rol: c.rol,
      nombre: c.nombre,
    })),
    // La clave en claro sólo existe durante esta petición: se guarda ya en scrypt, nunca el sha256 de Shiny.
    clave_hash: await hashClave(clave),
    sugerencia: ya[0] ? enmascararCorreo(ya[0].correo) : null,
  };
  await crearToken(poolCentral(), { hash, tipo: "puente", datos, minutos: MINUTOS_PUENTE });
  (await cookies()).set(COOKIE_PUENTE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/acceso",
    maxAge: MINUTOS_PUENTE * 60,
  });
  await Promise.all([
    limpiarFallos(llave),
    registrarEvento({
      actor: `shiny:${identificador}`,
      accion: "ingreso.puente_iniciado",
      objeto_tipo: "usuario",
      objeto_id: null,
      resumen: `${identificador} (Shiny) validó su clave y empezó a pasar a correo`,
      detalle: { empresas: datos.coincidencias.map((c) => c.slug), ip },
    }),
  ]).catch(() => {});
  return "/acceso/migrar";
}

/** Cierra la sesión de este navegador. */
export async function salir() {
  await cerrarSesion();
  redirect("/acceso");
}

/** "Cerrar sesión en todos los dispositivos": revoca todas las sesiones de la cuenta. */
export async function salirDeTodos() {
  const cuenta = await leerCuenta();
  if (cuenta) {
    const n = await revocarSesionesDe(cuenta.usuarioId);
    await registrarEvento({
      actor: cuenta.correo,
      accion: "sesion.cerrar_todas",
      objeto_tipo: "usuario",
      objeto_id: cuenta.usuarioId,
      resumen: `${cuenta.correo} cerró sus sesiones en todos los dispositivos (${n})`,
    }).catch(() => {});
  }
  await cerrarSesion();
  redirect("/acceso?aviso=sesiones-cerradas");
}

/**
 * Selector de empresa: fija la empresa activa de la sesión. Se comprueba que
 * la persona pertenezca a ella (o sea personal de ALZAK); el slug del
 * formulario sólo dice cuál eligió, no le da acceso.
 */
export async function elegirEmpresa(datos: FormData): Promise<void> {
  const cuenta = await leerCuenta();
  if (!cuenta) redirect("/acceso");
  const slug = z.string().regex(/^[a-z0-9-]{1,40}$/).safeParse(datos.get("empresa"));
  if (!slug.success || !empresaPorSlug(slug.data)) redirect("/acceso/empresa");

  const opciones = cuenta.rolPlataforma ? await empresasActivas() : await empresasDeCuenta(cuenta.usuarioId);
  const elegida = opciones.find((e) => e.slug === slug.data);
  if (!elegida) redirect("/acceso/empresa");

  await cambiarEmpresaActiva(cuenta.sesionId, elegida.id);
  redirect(`/portal/${elegida.slug}`);
}
