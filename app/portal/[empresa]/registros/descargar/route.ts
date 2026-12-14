import { NextResponse, type NextRequest } from "next/server";
import { armarCsv } from "../../../../../src/lib/csv";
import { tablaDescarga } from "../../../../../src/lib/portal-db";
import { CABECERAS_PRIVADAS, empresaConPermiso, leerPeticion } from "../../../../../src/lib/portal-descarga";

export const dynamic = "force-dynamic";

/**
 * Descarga de lo filtrado en el visor, con las columnas elegidas en el panel
 * de descarga (todas si no se indica ninguna).
 *
 * CSV con BOM y punto y coma por defecto: así Excel en español lo abre con
 * tildes y en columnas sin pasar por el asistente de importación. Se admite
 * coma para quien lo abre en otras herramientas. Shiny entregaba .xlsx;
 * generar xlsx exigiría una dependencia más y el contenido es el mismo.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ empresa: string }> }) {
  const { empresa: slug } = await ctx.params;
  const empresa = await empresaConPermiso(slug);
  if (empresa instanceof NextResponse) return empresa;

  const leida = await leerPeticion(req, empresa);
  if (!leida.ok) return leida.respuesta;
  const { filtros, columnas, separador, documentosTexto } = leida.peticion;

  // Misma función que la vista previa, sin límite de filas.
  const tabla = await tablaDescarga(empresa, filtros, columnas);
  // Con "documentos como texto", la columna de documento va como ="…" para
  // que Excel no la pase a notación científica (ver `celdaTextoExcel`).
  const iDocumento = tabla.columnas.findIndex((c) => c.clave === "documento");
  const cuerpo = armarCsv(
    tabla.columnas.map((c) => c.titulo),
    tabla.filas,
    separador,
    documentosTexto && iDocumento >= 0 ? [iDocumento] : [],
  );

  const dia = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  return new NextResponse(cuerpo, {
    headers: {
      ...CABECERAS_PRIVADAS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="registros_${empresa.slug}_${dia}.csv"`,
    },
  });
}
