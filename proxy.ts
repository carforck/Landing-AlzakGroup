import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Puertas de /admin y de /portal.
 *
 * Ambos muestran datos de salud (Ley 1581), así que nada se sirve sin
 * credenciales. Las dos puertas usan HTTP Basic sobre HTTPS con claves que
 * viven sólo en variables de entorno, nunca en el código, y fallan cerradas.
 *
 * /admin: ADMIN_USER y ADMIN_PASSWORD. Si falta alguna, responde 503.
 *
 * /portal, tres formas de entrar, en este orden:
 *  1. `next dev` con PORTAL_SIN_LOGIN=1: por la ruta, sin nada (localhost).
 *  2. Cookie de sesión del login de /acceso: un token opaco cuya validez
 *     (no revocada, no vencida, cuenta activa) comprueba el servidor en la
 *     base central en cada página (src/lib/sesion.ts). El proxy sólo mira que
 *     exista: no consulta la base para no añadir latencia a cada recurso.
 *  3. Clave compartida PORTAL_USUARIO / PORTAL_CLAVE, para la validación
 *     interna que pidió Carlos (2026-10-13): el navegador la pide una vez y
 *     luego se navega por las rutas /portal/<empresa>. Si PORTAL_CLAVE no
 *     está definida, esta vía no existe y se manda al login.
 */

/** Cookie del simulador de rol de desarrollo (ver sesionDesarrollo en src/lib/sesion.ts). */
const COOKIE_ROL_DEV = "capulmon_rol_dev";
const ROLES_DEV = new Set(["sa", "admin", "supervisor", "encuestador"]);

/** Cabecera interna con la que el proxy avisa a las páginas de que la clave compartida fue válida. */
const CABECERA_CLAVE = "x-portal-clave";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/portal")) return puertaPortal(request);
  return puertaAdmin(request);
}

function puertaPortal(request: NextRequest) {
  // Nadie puede traer esta cabecera desde fuera: sólo la pone el proxy.
  const cabeceras = new Headers(request.headers);
  cabeceras.delete(CABECERA_CLAVE);

  const seguir = () => {
    const r = NextResponse.next({ request: { headers: cabeceras } });
    r.headers.set("Cache-Control", "no-store");
    r.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return r;
  };

  // En `next dev` con PORTAL_SIN_LOGIN=1 se entra por la ruta (ver sinLoginDesarrollo).
  if (process.env.NODE_ENV === "development" && process.env.PORTAL_SIN_LOGIN === "1") {
    /*
     * Simulador de rol, sólo en desarrollo: `?como=supervisor` deja el rol en
     * una cookie y limpia la URL, para revisar qué ve cada perfil sin tener sus
     * claves. En producción esta rama no existe (NODE_ENV=production).
     */
    const como = request.nextUrl.searchParams.get("como");
    if (como !== null) {
      const limpia = request.nextUrl.clone();
      limpia.searchParams.delete("como");
      const r = NextResponse.redirect(limpia);
      if (ROLES_DEV.has(como)) r.cookies.set(COOKIE_ROL_DEV, como, { path: "/portal", sameSite: "lax", httpOnly: true });
      else r.cookies.delete(COOKIE_ROL_DEV);
      return r;
    }
    return seguir();
  }
  // Sesión de usuario o de equipo: aquí sólo se mira que exista; la firma la
  // valida el servidor en cada página.
  if (request.cookies.has("capulmon_sesion") || request.cookies.has("capulmon_equipo")) return seguir();

  const clave = process.env.PORTAL_CLAVE;
  if (!clave) return NextResponse.redirect(new URL("/acceso", request.url));

  const usuario = process.env.PORTAL_USUARIO || "alzak";
  if (basicValido(request, usuario, clave)) {
    cabeceras.set(CABECERA_CLAVE, "ok");
    return seguir();
  }
  return pedirClave("Portal ALZAK");
}

/*
 * /admin sigue con HTTP Basic (ADMIN_USER / ADMIN_PASSWORD) por ahora.
 *
 * Cómo pasaría a la sesión con rol de plataforma, cuando se decida:
 *  1. Crear las cuentas del equipo con `rol_plataforma` = superadmin (gestión)
 *     o soporte (solo lectura) en la base central.
 *  2. Aquí, en vez de basicValido, exigir que exista la cookie capulmon_sesion
 *     (si no, redirigir a /acceso?volver=/admin). Igual que en /portal, el
 *     proxy no consulta la base.
 *  3. En app/admin/layout.tsx llamar a `leerCuenta()` y exigir
 *     `cuenta.rolPlataforma` (redirigir o 404 si falta); con 'soporte',
 *     ocultar las acciones de escritura.
 *  4. En src/lib/admin-acciones.ts, `actor()` pasa a ser el correo de la
 *     cuenta, y cada acción vuelve a comprobar rolPlataforma === 'superadmin'
 *     (una server action se puede llamar sin pasar por la página).
 *  5. Retirar ADMIN_USER / ADMIN_PASSWORD de Vercel cuando todo lo anterior
 *     esté probado.
 */
function puertaAdmin(request: NextRequest) {
  const usuario = process.env.ADMIN_USER;
  const clave = process.env.ADMIN_PASSWORD;

  if (!usuario || !clave) {
    return new NextResponse("Administración no disponible: faltan ADMIN_USER y ADMIN_PASSWORD.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (basicValido(request, usuario, clave)) {
    const respuesta = NextResponse.next();
    respuesta.headers.set("Cache-Control", "no-store");
    return respuesta;
  }
  return pedirClave("Administracion ALZAK");
}

function basicValido(request: NextRequest, usuario: string, clave: string) {
  const cabecera = request.headers.get("authorization") ?? "";
  if (!cabecera.startsWith("Basic ")) return false;
  let recibido = "";
  try {
    recibido = new TextDecoder().decode(Uint8Array.from(atob(cabecera.slice(6)), (c) => c.charCodeAt(0)));
  } catch {
    // Base64 inválido: se trata como credencial incorrecta.
  }
  return iguales(recibido, `${usuario}:${clave}`);
}

function pedirClave(realm: string) {
  return new NextResponse("Se requiere autenticación.", {
    status: 401,
    headers: {
      "WWW-Authenticate": `Basic realm="${realm}", charset="UTF-8"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Comparación en tiempo constante respecto al contenido, para no filtrar la clave por tiempos. */
function iguales(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diferencia = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diferencia |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diferencia === 0;
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/portal", "/portal/:path*"],
};
