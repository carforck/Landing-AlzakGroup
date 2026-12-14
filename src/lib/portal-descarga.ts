import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SEPARADORES, type Separador } from "./csv";
import { columnasDescarga, leerFiltros, type Filtros } from "./portal-db";
import { leerSesion } from "./sesion";
import { empresaPorSlug, puede, type Empresa } from "../tenants/config";

/**
 * Reglas comunes de la descarga de registros y de su vista previa. Viven en un
 * solo sitio para que las dos rutas no puedan divergir: mismos permisos, misma
 * validación, mismas cabeceras.
 */

/** Cabeceras de toda respuesta con datos del portal: nada se guarda en cachés ni se indexa. */
export const CABECERAS_PRIVADAS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
} as const;

/**
 * La empresa sale de la sesión, no de la URL, y hace falta permiso de
 * `registros`: son datos de pacientes. Devuelve la respuesta de rechazo si no.
 */
export async function empresaConPermiso(slug: string): Promise<Empresa | NextResponse> {
  const sesion = await leerSesion(slug);
  if (!sesion || sesion.empresa !== slug || !puede(sesion.rol, "registros")) {
    return new NextResponse("No autorizado", { status: 401, headers: CABECERAS_PRIVADAS });
  }
  return empresaPorSlug(sesion.empresa)!;
}

export type PeticionDescarga = {
  filtros: Filtros;
  columnas: string[];
  separador: Separador;
  /** CSV: documentos como texto para Excel (`doctexto=1`). Ver `celdaTextoExcel`. */
  documentosTexto: boolean;
};

/**
 * Lee filtros, columnas y separador de la query. Las columnas se validan
 * contra la lista blanca de la empresa: un nombre fuera de ella hace fallar la
 * petición entera en vez de ignorarse, porque sólo puede venir de una URL
 * manipulada. Sin `columnas` se entregan todas, como el enlace de antes.
 *
 * Recibe la query como objeto plano para que la usen igual las rutas (CSV y
 * vista previa) y la página de impresión, que la recibe en `searchParams`.
 * Devuelve null si algo no es válido.
 */
export async function validarPeticion(
  query: Record<string, string | string[] | undefined>,
  empresa: Empresa,
): Promise<PeticionDescarga | null> {
  // Un parámetro repetido llega como lista en `searchParams`: vale el primero,
  // como en `leerFiltros`.
  const sp: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(query)) sp[k] = Array.isArray(v) ? v[0] : v;
  const catalogo = (await columnasDescarga(empresa)).map((c) => c.clave);
  const esquema = z.object({
    columnas: z
      .string()
      .max(2000)
      .optional()
      .transform((v) => (v === undefined ? catalogo : v.split(",").filter(Boolean)))
      .pipe(z.array(z.enum(catalogo as [string, ...string[]])).min(1)),
    sep: z.enum(SEPARADORES as [Separador, ...Separador[]]).default(";"),
    doctexto: z.enum(["0", "1"]).default("0"),
  });
  const r = esquema.safeParse({ columnas: sp.columnas, sep: sp.sep, doctexto: sp.doctexto });
  if (!r.success) return null;
  // Orden del catálogo y sin repetidos, venga como venga en la URL.
  const pedidas = new Set(r.data.columnas);
  return {
    filtros: leerFiltros(sp, empresa),
    columnas: catalogo.filter((c) => pedidas.has(c)),
    separador: r.data.sep,
    documentosTexto: r.data.doctexto === "1",
  };
}

/** `validarPeticion` para las rutas: el rechazo ya va armado como respuesta 400. */
export async function leerPeticion(
  req: NextRequest,
  empresa: Empresa,
): Promise<{ ok: true; peticion: PeticionDescarga } | { ok: false; respuesta: NextResponse }> {
  const peticion = await validarPeticion(Object.fromEntries(req.nextUrl.searchParams), empresa);
  if (!peticion) {
    return {
      ok: false,
      respuesta: NextResponse.json(
        { error: "Petición no válida: columnas o separador fuera de lo permitido." },
        { status: 400, headers: CABECERAS_PRIVADAS },
      ),
    };
  }
  return { ok: true, peticion };
}
