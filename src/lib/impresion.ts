/**
 * Reglas de la impresión de registros que necesitan a la vez el panel de
 * exportación (cliente) y la página de impresión (servidor). Viven aquí, sin
 * `server-only`, para que el aviso del panel, la estimación de páginas y lo
 * que de verdad se imprime salgan del mismo cálculo: qué columnas van en
 * papel, cómo se combinan, cuándo la tabla deja de caber y cuántas hojas ocupa.
 */

/**
 * Máximo de filas que se imprimen. Más allá el navegador tarda en maquetar,
 * el PDF pasa de cien páginas y nadie lo lee en papel: para eso está el CSV.
 * Se pide acotar con filtros en vez de cortar en silencio.
 */
export const LIMITE_IMPRESION = 2000;

export type Orientacion = "horizontal" | "vertical";
export const ORIENTACIONES: readonly Orientacion[] = ["horizontal", "vertical"];

/**
 * Tamaño de papel. Se fija en `@page size` en vez de dejarlo al diálogo del
 * navegador: así la estimación de páginas del panel es la del papel real (con
 * el tamaño libre, la misma hoja daba 7 páginas en A4 y 8 en carta). A4 por
 * defecto porque es lo que cargan casi todas las impresoras de oficina en
 * Colombia; carta queda para quien la use.
 */
export type Papel = "a4" | "carta";
export const PAPELES: readonly Papel[] = ["a4", "carta"];
export const PAPEL_CSS: Record<Papel, string> = { a4: "A4", carta: "letter" };

/**
 * Tabla: una fila por registro, para ver muchos registros de un vistazo.
 * Fichas: un bloque por registro con pares etiqueta/valor; admite todas las
 * columnas sin apretar la letra ni partir palabras.
 */
export type Diseno = "tabla" | "fichas";
export const DISENOS: readonly Diseno[] = ["tabla", "fichas"];

/**
 * Columnas en papel (ya combinadas, sin contar "#") que admite la tabla,
 * medidas con PDF reales de SURA (108 registros, octubre de 2026): hasta 14 en
 * horizontal y 9 en vertical ninguna palabra se parte, la tabla no desborda la
 * hoja, las cabeceras ocupan como mucho dos líneas y cada fila unas dos líneas
 * y media (nombre arriba, documento debajo). Con una columna más los nombres
 * largos pasan a tres o cuatro líneas y, desde 18 en horizontal o 13 en
 * vertical, la tabla ya no cabe en la hoja. Pasado el límite se imprimen fichas.
 */
export const MAX_COLUMNAS_TABLA: Record<Orientacion, number> = { horizontal: 14, vertical: 9 };

/**
 * Selección recomendada para una tabla impresa: lo que se mira en papel de
 * cada registro. Se queda en 9 columnas en papel una vez combinadas.
 */
export const COLUMNAS_RECOMENDADAS: readonly string[] = [
  "fecha",
  "nombre",
  "apellido",
  "tipo_doc",
  "documento",
  "edad",
  "sexo",
  "municipio",
  "departamento",
  "fumador",
  "epoc",
  "prob",
  "class_risk",
  "user",
];

// ── Títulos cortos y glosario ───────────────────────────────────────────

/**
 * Título corto en papel y explicación para el glosario. Los títulos largos
 * del CSV ("Antecedente familiar de cáncer de pulmón") eran los que se partían
 * en seis líneas de sílabas; en papel van cortos y el glosario del final dice
 * qué es cada uno. Una clave que no figure aquí usa su título del CSV.
 */
const CORTO: Record<string, readonly [string, string]> = {
  fecha: ["Fecha", "Fecha y hora del registro (hora de Colombia)."],
  nombre: ["Nombre", "Nombre del paciente."],
  apellido: ["Apellido", "Apellido del paciente."],
  tipo_doc: ["Tipo doc.", "Tipo de documento de identidad (ver abreviaturas)."],
  documento: ["Documento", "Número del documento de identidad."],
  edad: ["Edad", "Edad en años."],
  sexo: ["Sexo", "Sexo: H, hombre; M, mujer."],
  municipio: ["Municipio", "Municipio de residencia."],
  departamento: ["Depto.", "Departamento de residencia."],
  fumador: ["Fumador", "Si fuma actualmente."],
  epoc: ["EPOC", "Enfermedad pulmonar obstructiva crónica."],
  prob: ["Prob.", "Probabilidad de riesgo estimada por el modelo."],
  class_risk: ["Nivel", "Nivel de riesgo: Alto, Mod. (moderado) o Bajo."],
  user: ["Registró", "Usuario que hizo el registro."],
  id_registro: ["Id.", "Identificador del registro en la base."],
  fecha_nac: ["F. nac.", "Fecha de nacimiento."],
  rol: ["Rol", "Rol de quien hizo el registro."],
  ca_pulmon: ["Cáncer pulm.", "Diagnóstico de cáncer de pulmón."],
  ca_pulmon_fam: ["Antec. fam.", "Antecedente familiar de cáncer de pulmón."],
  ca_ant: ["Otro cáncer tab.", "Otro cáncer relacionado con el tabaco."],
  fumador_year: ["Años fum.", "Años fumando."],
  n_cigarrillos_dia: ["Cig./día", "Cigarrillos al día."],
  fumador_pasivo: ["Fum. pasivo", "Fumador pasivo (expuesto al humo de otros)."],
  fumador_pasivo_year: ["Años pasivo", "Años como fumador pasivo."],
  vaping: ["Vapeo", "Si usa vapeador o cigarrillo electrónico."],
  vaping_year: ["Años vapeo", "Años de vapeo."],
  hap: ["Leña/carbón", "Exposición a humo de leña o carbón."],
  hap_year: ["Años leña", "Años de exposición a humo de leña o carbón."],
  asbesto: ["Asbesto", "Exposición a asbesto."],
  edad_inicio_asbesto: ["Inicio asb.", "Edad de inicio de la exposición a asbesto."],
  asbesto_year: ["Años asb.", "Años de exposición a asbesto."],
  diesel: ["Diésel", "Exposición a humo de diésel."],
  edad_inicio_diesel: ["Inicio diés.", "Edad de inicio de la exposición a diésel."],
  diesel_year: ["Años diés.", "Años de exposición a diésel."],
  pintura: ["Pinturas", "Exposición a pinturas o disolventes."],
  edad_inicio_pintura: ["Inicio pint.", "Edad de inicio de la exposición a pinturas o disolventes."],
  pintura_year: ["Años pint.", "Años de exposición a pinturas o disolventes."],
  risk: ["Puntaje", "Puntaje del modelo, antes de convertirlo en probabilidad."],
};

/**
 * Grupos que en papel se combinan en una sola columna cuando hay al menos dos
 * de sus miembros: menos columnas sin perder datos (cada dato sigue ahí, en
 * la segunda línea de la celda). El primero de `claves` es el valor principal.
 */
type Grupo = { id: string; claves: readonly string[]; titulo: string; descripcion: string };

const GRUPOS: readonly Grupo[] = [
  {
    id: "persona",
    claves: ["nombre", "apellido", "tipo_doc", "documento"],
    titulo: "Persona",
    descripcion: "Nombre y apellido; debajo, tipo y número de documento.",
  },
  { id: "edad_sexo", claves: ["edad", "sexo"], titulo: "Edad/Sexo", descripcion: "Edad en años y sexo (H, hombre; M, mujer)." },
  { id: "lugar", claves: ["municipio", "departamento"], titulo: "Lugar", descripcion: "Municipio; debajo, departamento." },
  {
    id: "tabaco",
    claves: ["fumador", "fumador_year", "n_cigarrillos_dia"],
    titulo: "Fumador",
    descripcion: "Si fuma; debajo, años fumando (a.) y cigarrillos al día (cig./día).",
  },
  {
    id: "pasivo",
    claves: ["fumador_pasivo", "fumador_pasivo_year"],
    titulo: "Fum. pasivo",
    descripcion: "Fumador pasivo; debajo, años de exposición (a.).",
  },
  { id: "vapeo", claves: ["vaping", "vaping_year"], titulo: "Vapeo", descripcion: "Si vapea; debajo, años de vapeo (a.)." },
  {
    id: "lena",
    claves: ["hap", "hap_year"],
    titulo: "Leña/carbón",
    descripcion: "Humo de leña o carbón; debajo, años de exposición (a.).",
  },
  {
    id: "asbesto_g",
    claves: ["asbesto", "edad_inicio_asbesto", "asbesto_year"],
    titulo: "Asbesto",
    descripcion: "Exposición a asbesto; debajo, edad de inicio (desde) y años de exposición (a.).",
  },
  {
    id: "diesel_g",
    claves: ["diesel", "edad_inicio_diesel", "diesel_year"],
    titulo: "Diésel",
    descripcion: "Humo de diésel; debajo, edad de inicio (desde) y años de exposición (a.).",
  },
  {
    id: "pintura_g",
    claves: ["pintura", "edad_inicio_pintura", "pintura_year"],
    titulo: "Pinturas",
    descripcion: "Pinturas o disolventes; debajo, edad de inicio (desde) y años de exposición (a.).",
  },
  { id: "registro", claves: ["user", "rol"], titulo: "Registró", descripcion: "Usuario que hizo el registro; debajo, su rol." },
];

/** Una columna tal como sale en papel: una clave del CSV o un grupo combinado. */
export type ColumnaImpresa = {
  id: string;
  titulo: string;
  descripcion: string;
  /** Claves del CSV que contiene, en el orden en que se muestran. */
  claves: string[];
};

/**
 * Columnas en papel para una selección de claves (en el orden del catálogo).
 * El grupo ocupa el lugar de su primer miembro elegido.
 */
export function columnasImpresas(claves: readonly string[], titulos: Record<string, string> = {}): ColumnaImpresa[] {
  const elegidas = new Set(claves);
  const salida: ColumnaImpresa[] = [];
  const usadas = new Set<string>();
  for (const clave of claves) {
    if (usadas.has(clave)) continue;
    const grupo = GRUPOS.find((g) => g.claves.includes(clave));
    const miembros = grupo ? grupo.claves.filter((c) => elegidas.has(c)) : [];
    if (grupo && miembros.length >= 2) {
      miembros.forEach((c) => usadas.add(c));
      // Sin nombre ni apellido, el grupo persona es sólo el documento.
      const soloDoc = grupo.id === "persona" && !miembros.some((c) => c === "nombre" || c === "apellido");
      salida.push({
        id: grupo.id,
        titulo: soloDoc ? "Documento" : grupo.titulo,
        descripcion: soloDoc ? "Tipo y número de documento de identidad." : grupo.descripcion,
        claves: miembros,
      });
    } else {
      usadas.add(clave);
      const [titulo, descripcion] = CORTO[clave] ?? [titulos[clave] ?? clave, titulos[clave] ?? clave];
      salida.push({ id: clave, titulo, descripcion, claves: [clave] });
    }
  }
  return salida;
}

// ── Valores en papel ────────────────────────────────────────────────────

/** Abreviaturas habituales del tipo de documento en Colombia. */
export const ABREV_DOC: Record<string, string> = {
  "Cédula de ciudadanía": "CC",
  "Cédula de extranjería": "CE",
  "Tarjeta de identidad": "TI",
  "Registro civil": "RC",
  Pasaporte: "PA",
  "Permiso especial de permanencia": "PEP",
  "Permiso por protección temporal": "PPT",
  "Número único de identificación personal": "NUIP",
  "Adulto sin identificación": "AS",
  "Menor sin identificación": "MS",
};

/** Nivel de riesgo corto, para el chip de la columna Nivel. */
export const NIVEL_CORTO: Record<string, { texto: string; tono: "alto" | "moderado" | "bajo" }> = {
  "Riesgo alto": { texto: "Alto", tono: "alto" },
  "Riesgo moderado": { texto: "Mod.", tono: "moderado" },
  "Riesgo bajo": { texto: "Bajo", tono: "bajo" },
};

const SEXO_CORTO: Record<string, string> = { Hombre: "H", Mujer: "M" };

/**
 * Contenido de una celda en papel: `principal` en la primera línea y
 * `detalle` debajo, en gris. Recibe las celdas ya formateadas como en el CSV
 * (`tablaDescarga`), así lo impreso y el archivo parten del mismo dato.
 */
export function celdaImpresa(col: ColumnaImpresa, v: Record<string, string>): { principal: string; detalle: string } {
  const doc = () => [ABREV_DOC[v.tipo_doc] ?? v.tipo_doc, v.documento].filter(Boolean).join(" ");
  const anos = (k: string) => (v[k] ? `${v[k]} a.` : "");
  switch (col.id) {
    case "persona": {
      const nombre = [v.nombre, v.apellido].filter(Boolean).join(" ");
      return nombre ? { principal: nombre, detalle: doc() } : { principal: doc(), detalle: "" };
    }
    case "edad_sexo":
      return { principal: [v.edad, SEXO_CORTO[v.sexo] ?? v.sexo].filter(Boolean).join(" · "), detalle: "" };
    case "lugar":
      return { principal: v.municipio ?? "", detalle: v.departamento ?? "" };
    case "registro":
      return { principal: v.user ?? "", detalle: v.rol ?? "" };
    case "tabaco":
      return {
        principal: v.fumador ?? "",
        detalle: [anos("fumador_year"), v.n_cigarrillos_dia ? `${v.n_cigarrillos_dia} cig./día` : ""].filter(Boolean).join(" · "),
      };
    case "pasivo":
      return { principal: v.fumador_pasivo ?? "", detalle: anos("fumador_pasivo_year") };
    case "vapeo":
      return { principal: v.vaping ?? "", detalle: anos("vaping_year") };
    case "lena":
      return { principal: v.hap ?? "", detalle: anos("hap_year") };
    case "asbesto_g":
    case "diesel_g":
    case "pintura_g": {
      // Puede faltar cualquiera de los tres: se buscan por su forma, no por posición.
      const base = col.claves.find((c) => !c.startsWith("edad_inicio") && !c.endsWith("_year"));
      const desde = col.claves.find((c) => c.startsWith("edad_inicio"));
      const total = col.claves.find((c) => c.endsWith("_year"));
      return {
        principal: base ? (v[base] ?? "") : "",
        detalle: [desde && v[desde] ? `desde ${v[desde]}` : "", total ? anos(total) : ""].filter(Boolean).join(" · "),
      };
    }
    case "tipo_doc":
      return { principal: ABREV_DOC[v.tipo_doc] ?? v.tipo_doc ?? "", detalle: "" };
    case "sexo":
      return { principal: SEXO_CORTO[v.sexo] ?? v.sexo ?? "", detalle: "" };
    case "fecha": {
      // "AAAA-MM-DD HH:MM": el día arriba y la hora debajo, así la columna es estrecha.
      const [dia, hora] = (v.fecha ?? "").split(" ");
      return { principal: dia ?? "", detalle: hora ?? "" };
    }
    case "prob": {
      // "Fuera de rango (1.7)": el aviso arriba y el valor guardado debajo.
      const m = /^Fuera de rango \((.*)\)$/.exec(v.prob ?? "");
      return m ? { principal: "Fuera de rango", detalle: m[1] } : { principal: v.prob ?? "", detalle: "" };
    }
    default:
      return { principal: v[col.claves[0]] ?? "", detalle: "" };
  }
}

/**
 * Columnas cuyo texto puede partir línea (siempre entre palabras): nombres y
 * lugares. El resto (fechas, documentos, números, porcentajes, usuarios) va
 * siempre en una línea, que era lo que salía partido en "-0,222 / 4".
 */
export const COLUMNAS_QUE_ENVUELVEN = new Set(["persona", "lugar", "nombre", "apellido", "municipio", "departamento", "rol"]);

// ── Diseño y estimación de páginas ──────────────────────────────────────

/** Si la tabla cabe en la hoja con esas columnas en papel. */
export function tablaCabe(columnas: number, orientacion: Orientacion) {
  return columnas <= MAX_COLUMNAS_TABLA[orientacion];
}

/** El diseño que se imprime: el pedido, salvo una tabla que no cabe, que pasa a fichas. */
export function disenoEfectivo(pedido: Diseno, columnas: number, orientacion: Orientacion): Diseno {
  return pedido === "tabla" && !tablaCabe(columnas, orientacion) ? "fichas" : pedido;
}

/**
 * Columnas que en la ficha van en la cabecera del bloque (persona, fecha,
 * nivel...) y no como par etiqueta/valor.
 */
export const CABECERA_FICHA = new Set([
  "persona",
  "nombre",
  "apellido",
  "documento",
  "tipo_doc",
  "fecha",
  "edad_sexo",
  "lugar",
  "class_risk",
  "prob",
  "registro",
  "user",
  "rol",
]);

/** Fichas por fila de la hoja y pares por fila dentro de cada ficha. */
export const REJILLA_FICHAS: Record<Orientacion, { fichas: number; pares: number }> = {
  horizontal: { fichas: 2, pares: 3 },
  vertical: { fichas: 1, pares: 3 },
};

/** Letra de la tabla impresa: 8 pt con pocas columnas, 7 pt (el mínimo legible en papel) con más. */
export function letraTabla(columnas: number, orientacion: Orientacion): "8pt" | "7pt" {
  return columnas <= (orientacion === "horizontal" ? 9 : 6) ? "8pt" : "7pt";
}

/**
 * Medidas de la hoja impresa en milímetros, tomadas en Chrome sobre la página
 * de impresión real (108 registros de SURA, octubre de 2026) y comprobadas
 * contra PDF generados con `page.pdf()`. Si cambian la letra, los márgenes o
 * el diseño de la página de impresión, hay que volver a medir.
 */
const MEDIDAS = {
  /** Alto útil: alto del papel menos los márgenes de `@page` (14 + 13 mm). */
  util: { a4: { horizontal: 183, vertical: 270 }, carta: { horizontal: 188.9, vertical: 252.4 } },
  /** Logo, filtros y resumen por nivel de la primera hoja. */
  resumen: 19.4,
  /** Fila de tabla (nombre arriba y documento debajo) y cabecera, según la letra. */
  fila: { "8pt": 8.72, "7pt": 7.83 },
  cabecera: { "8pt": 5.9, "7pt": 5.5, "7pt-14": 8.6 },
  /**
   * Fila de fichas (en horizontal van dos por fila) con su separación: una
   * base (cabecera, línea de fecha y lugar, línea de "No") más un poco por
   * cada columna que va como par etiqueta/valor. Medido con 1 y 13 pares.
   */
  ficha: {
    a4: { horizontal: [18.6, 0.49], vertical: [18.3, 0.31] },
    carta: { horizontal: [18.5, 0.62], vertical: [18.3, 0.31] },
  } as Record<Papel, Record<Orientacion, readonly [number, number]>>,
  /** Glosario y pie del final: base más lo que ocupa cada columna explicada. */
  glosario: { horizontal: [24, 2.5], vertical: [28, 3.2] } as Record<Orientacion, readonly [number, number]>,
};

/**
 * Hojas aproximadas de la impresión. Simula el llenado de la hoja con las
 * medidas reales: primera hoja con el resumen, filas (o filas de fichas) que
 * no se parten entre hojas y el glosario al final, que sí puede continuar en
 * la hoja siguiente. Es una estimación: un nombre muy largo o una ficha con
 * muchas respuestas "Sí" ocupan algo más.
 */
export function estimarPaginas(
  total: number,
  claves: readonly string[],
  opciones: { orientacion: Orientacion; papel: Papel; diseno: Diseno },
): number {
  if (total <= 0) return 0;
  const { orientacion, papel } = opciones;
  const cols = columnasImpresas(claves);
  const diseno = disenoEfectivo(opciones.diseno, cols.length, orientacion);
  const util = MEDIDAS.util[papel][orientacion];

  let alto: number;
  let bloques: number;
  let cabecera = 0;
  if (diseno === "tabla") {
    const letra = letraTabla(cols.length, orientacion);
    alto = MEDIDAS.fila[letra];
    // Con 14 columnas en carta horizontal algún título ocupa tres líneas.
    cabecera = MEDIDAS.cabecera[letra === "7pt" && cols.length >= 14 && papel === "carta" ? "7pt-14" : letra];
    bloques = total;
  } else {
    const [base, porPar] = MEDIDAS.ficha[papel][orientacion];
    alto = base + cols.filter((c) => !CABECERA_FICHA.has(c.id)).length * porPar;
    bloques = Math.ceil(total / REJILLA_FICHAS[orientacion].fichas);
  }

  let paginas = 1;
  let libre = util - MEDIDAS.resumen - cabecera;
  for (let i = 0; i < bloques; i++) {
    if (libre < alto) {
      paginas++;
      libre = util - cabecera;
    }
    libre -= alto;
  }
  const [gBase, gCol] = MEDIDAS.glosario[orientacion];
  const glosario = gBase + cols.length * gCol;
  if (glosario > libre) paginas += Math.ceil((glosario - libre) / util);
  return paginas;
}
