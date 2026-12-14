import { Paginador } from "../../../../src/components/admin/Paginador";
import { Filtros } from "../../../../src/components/portal/Filtros";
import { Insignia } from "../../../../src/components/portal/Graficas";
import { PanelDescarga } from "../../../../src/components/portal/PanelDescarga";
import {
  columnasDescarga,
  leerFiltros,
  nombreLugar,
  obtenerRegistros,
  opcionesGeografia,
  rangoFechas,
  type FilaVisor,
} from "../../../../src/lib/portal-db";
import { exigirSesion } from "../../../../src/lib/sesion";

export const dynamic = "force-dynamic";

const POR_PAGINA = 25;

/** Abreviatura habitual del tipo de documento, para que quepa junto al número. */
const ABREV_DOC: Record<string, string> = {
  "Cédula de ciudadanía": "CC",
  "Cédula de extranjería": "CE",
  "Tarjeta de identidad": "TI",
  "Registro civil": "RC",
  Pasaporte: "PA",
};

function persona(f: FilaVisor) {
  return [f.nombre, f.apellido].filter(Boolean).join(" ") || "Sin nombre";
}

function documento(f: FilaVisor) {
  const tipo = f.tipo_doc ? String(f.tipo_doc) : "";
  return [ABREV_DOC[tipo] ?? tipo, f.documento].filter(Boolean).join(" ");
}

function sexo(v: FilaVisor[string]) {
  return v === "M" ? "Hombre" : v === "F" ? "Mujer" : v ? String(v) : null;
}

/** La probabilidad se guarda entre 0 y 1; fuera de eso es un dato dañado y se avisa. */
function probabilidad(v: FilaVisor[string]): { texto: string; fuera: boolean } {
  if (v === null || v === "") return { texto: "", fuera: false };
  const n = Number(v);
  if (n >= 0 && n <= 1) return { texto: `${(n * 100).toFixed(2).replace(".", ",")} %`, fuera: false };
  return { texto: "Prob. fuera de rango", fuera: true };
}

/**
 * Visor de registros. Replica `modules/visor.py`: filtros por fecha, nivel,
 * departamento y municipio, la tabla con la fila tintada por nivel y la
 * descarga de lo filtrado.
 *
 * Muestra datos que identifican al paciente (nombre y documento) porque es lo
 * que ve hoy en Shiny el mismo rol en su propia institución. Sólo llega aquí
 * quien tiene permiso de `registros` y sólo sobre la base de su empresa.
 */
export default async function RegistrosPage({
  params,
  searchParams,
}: {
  params: Promise<{ empresa: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { empresa: slug } = await params;
  const { empresa } = await exigirSesion(slug, "registros");

  const sp = await searchParams;
  const filtros = leerFiltros(sp, empresa);
  const paginaPedida = Number(
    Array.isArray(sp.pagina) ? sp.pagina[0] : sp.pagina,
  );
  const paginaPedidaValida =
    Number.isInteger(paginaPedida) && paginaPedida > 0 ? paginaPedida : 1;

  const [primera, geo, rango, columnas] = await Promise.all([
    obtenerRegistros(empresa, filtros, paginaPedidaValida, POR_PAGINA),
    opcionesGeografia(empresa),
    rangoFechas(empresa),
    columnasDescarga(empresa),
  ]);
  const total = primera.total;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  // Una página más allá de la última (?pagina=999, o un enlace viejo tras
  // filtrar) se lleva a la última: antes salía la tabla vacía con "No hay
  // registros" y el paginador decía "24.976 a 1.841 de 1.841".
  const pagina = Math.min(paginaPedidaValida, paginas);
  const { filas } =
    pagina === paginaPedidaValida ? primera : await obtenerRegistros(empresa, filtros, pagina, POR_PAGINA);

  const tinte: Record<string, string> = {
    "Riesgo bajo": "bg-riesgo-bajo-suave/60",
    "Riesgo moderado": "bg-riesgo-moderado-suave/60",
    "Riesgo alto": "bg-riesgo-alto-suave/70",
  };

  return (
    <main className="mx-auto max-w-[96rem] px-5 py-8 lg:px-10 lg:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-ink-soft">{empresa.nombre}</p>
          <h1 className="display mt-1 text-[1.9rem]">Registros</h1>
        </div>
        {/*
          "Exportar" abre en esta misma vista el panel de exportación: formato
          (CSV o PDF), filtros, columnas y vista previa antes de bajar el
          archivo o imprimirlo. Va como botón primario porque antes, con
          aspecto secundario y el texto "Descargar CSV", no se descubría.
        */}
        <PanelDescarga
          slug={empresa.slug}
          geo={geo}
          rango={rango}
          valores={filtros}
          columnas={columnas}
          totalPagina={total}
        />
      </header>

      <div className="mt-6">
        <Filtros
          accion={`/portal/${empresa.slug}/registros`}
          geo={geo}
          conFechas
          rango={rango}
          valores={filtros}
        />
      </div>

      <section className="mt-6 overflow-hidden rounded-2xl border border-hairline bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline px-6 py-3">
          <p className="text-sm text-heading">
            <strong className="tabular-nums">
              {total.toLocaleString("es-CO")}
            </strong>{" "}
            registros encontrados
          </p>
          {/*
            Segundo acceso al mismo panel, junto al recuento: es donde se mira
            cuando ya se tiene delante la lista que se quiere sacar.
          */}
          <PanelDescarga
            variante="secundario"
            slug={empresa.slug}
            geo={geo}
            rango={rango}
            valores={filtros}
            columnas={columnas}
            totalPagina={total}
          />
        </div>
        {filas.length ? (
          <>
            {/*
              Hasta 1280 px: una tarjeta por registro (en dos columnas desde
              tableta). La tabla completa tiene catorce campos y con la barra
              lateral del portal no cabe en menos ancho: antes se salía del
              marco y las últimas columnas quedaban cortadas.
            */}
            <ul className="grid gap-px bg-hairline md:grid-cols-2 xl:hidden">
              {filas.map((f, i) => {
                const prob = probabilidad(f.prob);
                return (
                  <li
                    key={i}
                    className={`min-w-0 bg-surface px-5 py-4 ${tinte[String(f.class_risk)] ?? ""}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-heading">
                          {persona(f)}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-ink-soft tabular-nums">
                          {documento(f)}
                        </p>
                      </div>
                      <Insignia
                        nivel={f.class_risk ? String(f.class_risk) : null}
                      />
                    </div>
                    <p className="mt-2 text-sm text-heading">
                      {[
                        f.edad ? `${f.edad} años` : null,
                        sexo(f.sexo),
                        f.municipio ? nombreLugar(String(f.municipio)) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="mt-1 text-xs text-ink-soft">
                      {[
                        prob.texto ? `Probabilidad ${prob.texto}` : null,
                        f.fumador ? `Fumador: ${f.fumador}` : null,
                        f.epoc ? `EPOC: ${f.epoc}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="mt-1 truncate text-xs text-ink-soft tabular-nums">
                      {f.fecha ?? ""}
                      {f.user ? ` · registró ${f.user}` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>

            {/*
              Desde 1280 px, tabla. Los catorce campos se agrupan en ocho
              columnas (persona con su documento, edad con sexo, municipio con
              departamento, factores juntos) y los textos largos se recortan
              con el valor completo en el título: nada se sale de su celda.
            */}
            <div className="hidden xl:block">
              <table className="w-full table-fixed text-left text-sm">
                <colgroup>
                  {/* Anchos fijos que suman 48rem: a 1280 px a Persona le quedan unos 170 px. */}
                  <col className="w-[6.5rem]" />
                  <col />
                  <col className="w-[5.5rem]" />
                  {empresa.geografia ? <col className="w-[9rem]" /> : null}
                  <col className="w-[7.5rem]" />
                  <col className="w-[6.5rem]" />
                  <col className="w-[6rem]" />
                  <col className="w-[7rem]" />
                </colgroup>
                <thead className="bg-surface-muted text-xs text-ink-soft">
                  <tr>
                    {[
                      "Fecha",
                      "Persona",
                      "Edad y sexo",
                      ...(empresa.geografia ? ["Lugar"] : []),
                      "Factores",
                      "Probabilidad",
                      "Nivel",
                      "Registró",
                    ].map((t) => (
                      <th
                        key={t}
                        scope="col"
                        className={`px-3 py-3 font-medium ${t === "Probabilidad" ? "text-right" : ""}`}
                      >
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {filas.map((f, i) => {
                    const [dia, hora] = String(f.fecha ?? "").split(" ");
                    const prob = probabilidad(f.prob);
                    const nombre = persona(f);
                    const lugar = f.municipio ? nombreLugar(String(f.municipio)) : "";
                    const depto = f.departamento ? nombreLugar(String(f.departamento)) : "";
                    const factores = [
                      f.fumador === "Sí" ? "Fumador" : null,
                      f.epoc === "Sí" ? "EPOC" : null,
                    ].filter(Boolean) as string[];
                    return (
                      <tr key={i} className={`align-top ${tinte[String(f.class_risk)] ?? ""}`}>
                        <td className="px-3 py-2.5 text-heading tabular-nums">
                          <span className="block">{dia}</span>
                          <span className="block text-xs text-ink-soft">{hora}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="block truncate font-medium text-heading" title={nombre}>
                            {nombre}
                          </span>
                          <span className="block truncate text-xs text-ink-soft tabular-nums" title={documento(f)}>
                            {documento(f)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-heading tabular-nums">
                          {f.edad ?? ""}
                          <span className="block text-xs text-ink-soft">{sexo(f.sexo) ?? ""}</span>
                        </td>
                        {empresa.geografia ? (
                          <td className="px-3 py-2.5">
                            <span className="block truncate text-heading" title={lugar}>
                              {lugar}
                            </span>
                            <span className="block truncate text-xs text-ink-soft" title={depto}>
                              {depto}
                            </span>
                          </td>
                        ) : null}
                        <td className="px-3 py-2.5">
                          {factores.length ? (
                            <span className="flex flex-wrap gap-1">
                              {factores.map((x) => (
                                <span
                                  key={x}
                                  className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-medium text-heading"
                                >
                                  {x}
                                </span>
                              ))}
                            </span>
                          ) : (
                            <span className="text-xs text-ink-soft">Ninguno</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-heading tabular-nums">
                          {prob.fuera ? (
                            <span
                              className="text-riesgo-moderado"
                              title={`Valor guardado: ${String(f.prob)}. La probabilidad debe estar entre 0 y 1.`}
                            >
                              Fuera de rango
                            </span>
                          ) : (
                            prob.texto
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <Insignia nivel={f.class_risk ? String(f.class_risk) : null} />
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="block truncate text-xs text-ink-soft" title={f.user ? String(f.user) : ""}>
                            {f.user ?? ""}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="px-6 py-12 text-center text-sm text-ink-soft">
            No hay registros con estos filtros.
          </p>
        )}
        <div className="border-t border-hairline">
          <Paginador
            pagina={pagina}
            paginas={paginas}
            total={total}
            porPagina={POR_PAGINA}
          />
        </div>
      </section>
    </main>
  );
}
