import { NextResponse, type NextRequest } from "next/server";
import { tablaDescarga } from "../../../../../src/lib/portal-db";
import { CABECERAS_PRIVADAS, empresaConPermiso, leerPeticion } from "../../../../../src/lib/portal-descarga";

export const dynamic = "force-dynamic";

/** Filas que muestra la vista previa del panel de descarga. */
const FILAS_PREVIA = 20;

/**
 * Vista previa del CSV: las primeras filas y el total con los mismos filtros,
 * columnas, permisos y formato que la descarga. Usa `tablaDescarga`, la misma
 * función que arma el archivo, para que lo que se ve sea lo que se baja.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ empresa: string }> }) {
  const { empresa: slug } = await ctx.params;
  const empresa = await empresaConPermiso(slug);
  if (empresa instanceof NextResponse) return empresa;

  const leida = await leerPeticion(req, empresa);
  if (!leida.ok) return leida.respuesta;
  const { filtros, columnas } = leida.peticion;

  const tabla = await tablaDescarga(empresa, filtros, columnas, FILAS_PREVIA);
  return NextResponse.json(
    { columnas: tabla.columnas.map((c) => c.titulo), filas: tabla.filas, total: tabla.total },
    { headers: CABECERAS_PRIVADAS },
  );
}
