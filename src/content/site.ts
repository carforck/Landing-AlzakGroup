/**
 * Fuente única de verdad para todo el contenido editorial del sitio.
 *
 * Origen de los datos:
 *  · brand-source/Sobre ALZAK.pdf            → misión, visión, promesa de valor,
 *    diferenciadores, cifras, servicios, líderes y clientes (material más reciente).
 *  · brand-source/Manual de imagen corporativa.pdf → marca, paleta, tipografía.
 *  · alzak.com.co                            → historia y datos de contacto.
 *
 * Donde el deck y el sitio web discrepan, manda el deck: es material posterior
 * y más completo. Las discrepancias están anotadas en cada punto.
 *
 * Centralizar el texto aquí permite añadir la versión en inglés más adelante
 * duplicando el objeto bajo una clave de idioma, sin tocar los componentes.
 */

export const site = {
  name: "ALZAK Consulting & Research",
  shortName: "ALZAK",
  legalName: "ALZAK GROUP S.A.S.",
  tagline: "Consulting & Research",
  /** Claim de cierre del deck corporativo. */
  claim: "Aportamos valor al sistema de salud",
  url: "https://alzak.com.co",
  description:
    "Consultoría e investigación en salud pública, economía de la salud y epidemiología. Más de 70 proyectos y 200 publicaciones científicas. Certificados ISO 9001:2015 por Bureau Veritas.",
  foundedYear: 2015,
} as const;

export const hero = {
  eyebrow: "Consultoría e investigación en salud",
  title: "Aportamos valor al sistema de salud",
  subtitle:
    "Desarrollamos proyectos de consultoría e investigación en salud pública, economía de la salud y epidemiología para la toma informada de decisiones.",
  // La calculadora tiene su propia diapositiva: aquí sólo queda servicios.
  primaryCta: { label: "Ver nuestros servicios", href: "#servicios" },
} as const;

/**
 * Diapositiva del hero que invita a la calculadora (pedida el 2026-10-22).
 * Va después de las tres fotografías y se queda más tiempo en pantalla.
 */
export const heroCalculadora = {
  /**
   * Apagada a pedido de Carlos (2026-10-28) hasta validar el despliegue: el
   * hero queda sólo con la fotografía. Para mostrarla de nuevo, `true`.
   */
  publicada: false as boolean,
  eyebrow: "Nuevo · Aplicativo CAPULMON",
  title: "Calculadora de riesgo de cáncer de pulmón",
  subtitle:
    "Estime en minutos la probabilidad de desarrollar cáncer de pulmón en los próximos 6 años, con el modelo PLCOm2012 ajustado por exposición ambiental y ocupacional.",
  primaryCta: { label: "Conocer la calculadora", href: "/calculadora-cancer-pulmon" },
  secondaryCta: { label: "Acceder al aplicativo", href: "/acceso" },
  /**
   * Fondo: radiografía de tórax de Unsplash (licencia Unsplash: uso comercial
   * gratuito, sin atribución obligatoria; se acredita igual), teñida con el
   * azul de la marca y compuesta en panorámica en public/hero/.
   * Original: https://unsplash.com/photos/tHS9j3HWT1s
   */
  // `atribucion` vacía: la licencia de Unsplash no la exige y el crédito queda aquí.
  fondo: { src: "/hero/calculadora-fondo.webp", atribucion: "" } as null | {
    src: string;
    atribucion: string;
  },
  /** Tres datos del modelo, en una fila discreta bajo los botones. */
  datos: ["Modelo PLCOm2012", "16 factores de riesgo", "Riesgo a 6 años"],
} as const;

/** Tira de imágenes del hero. Optimizadas a 1200×800 (3:2) en WebP. */
export const heroImages = [
  // Se dejó sólo la tercera fotografía (2026-10-22); las otras dos siguen en public/hero/.
  {
    src: "/hero/equipo-trabajo.webp",
    alt: "Equipo discutiendo los resultados financieros de un proyecto",
  },
] as const;

/** Cifras de la lámina "Experiencia" del deck corporativo. */
export const stats = [
  { value: "70+", label: "Proyectos de consultoría e investigación" },
  { value: "200+", label: "Publicaciones científicas" },
  { value: "13", label: "Laboratorios de la industria satisfechos" },
  { value: "ISO 9001:2015", label: "Certificados por Bureau Veritas" },
] as const;

/**
 * Presencia y alcance geográfico. Sale de la lámina 8 de la presentación
 * institucional «La importancia de ALZAK para el Sistema de Salud en Colombia»
 * (16 jul 2026). Por decisión de Carlos (2026-10-22) el globo muestra sólo la
 * sede principal, la colaboración en LATAM y la nueva sede, en ese orden.
 *
 * Las coordenadas son las de cada ciudad (capital del departamento cuando la
 * lámina nombra un departamento: Boyacá → Tunja, Valle del Cauca → Cali).
 * `fase` ordena la animación del globo.
 */
export const presence = {
  eyebrow: "Presencia y alcance",
  title: "+10 años generando evidencia para LaTam",
  categorias: [
    { clave: "sede", etiqueta: "Sede principal" },
    { clave: "latam", etiqueta: "Participación y colaboración LaTam" },
    { clave: "nueva", etiqueta: "Nueva sede · São Paulo, 2026" },
  ],
  lugares: [
    { nombre: "Cartagena", detalle: "Sede principal", categoria: "sede", lat: 10.391, lon: -75.479, fase: 0 },
    { nombre: "Ciudad de Guatemala", detalle: "Guatemala", categoria: "latam", lat: 14.634, lon: -90.506, fase: 1 },
    { nombre: "San José", detalle: "Costa Rica", categoria: "latam", lat: 9.928, lon: -84.09, fase: 1 },
    { nombre: "Quito", detalle: "Ecuador", categoria: "latam", lat: -0.18, lon: -78.467, fase: 1 },
    { nombre: "Lima", detalle: "Perú", categoria: "latam", lat: -12.046, lon: -77.043, fase: 1 },
    { nombre: "Buenos Aires", detalle: "Argentina", categoria: "latam", lat: -34.604, lon: -58.382, fase: 1 },
    { nombre: "Montevideo", detalle: "Uruguay", categoria: "latam", lat: -34.901, lon: -56.165, fase: 1 },
    { nombre: "São Paulo", detalle: "Nueva sede · 2026", categoria: "nueva", lat: -23.551, lon: -46.633, fase: 2 },
  ],
  /** ISO 3166 numérico de los países con presencia, para resaltarlos en el globo. */
  // Colombia (sede), Brasil (nueva sede), Guatemala, Costa Rica, Ecuador, Perú, Argentina y Uruguay.
  paises: ["170", "076", "320", "188", "218", "604", "032", "858"],
} as const;

export const missionVision = {
  mission: {
    title: "Misión",
    body: "Desarrollar proyectos de consultoría e investigación en salud pública, economía de la salud y epidemiología para la toma informada de decisiones.",
  },
  vision: {
    title: "Visión",
    // El deck dice "referencia nacional"; el sitio web decía "nacional y regional".
    body: "Para 2030 ser un centro de consultoría e investigación de referencia nacional en el desarrollo de estudios en nuestras áreas de interés.",
  },
  promise: {
    title: "Promesa de valor",
    body: "Generar insumos para la toma informada de decisiones con el más alto estándar de calidad, oportunidad y objetividad.",
  },
  values: ["Calidad", "Puntualidad", "Trabajo en equipo"],
  valuesStatement:
    "La calidad, la puntualidad y el trabajo en equipo, son los valores corporativos que representan a ALZAK Consulting & Research.",
} as const;

/** Lámina "¿Qué nos hace diferentes?" del deck corporativo. */
export const differentiators = [
  {
    icon: "badge",
    title: "Certificación ISO 9001:2015",
    body: "Nuestro servicio de consultoría e investigación en salud pública, economía de la salud y epidemiología está certificado bajo la norma ISO 9001:2015.",
  },
  {
    icon: "kanban",
    title: "Project Management Office",
    body: "Contamos con una PMO encargada de estructurar cronogramas con actividades y metas alcanzables dentro de cada proyecto.",
  },
  {
    icon: "users",
    title: "Equipo interdisciplinar",
    body: "Profesionales del área médica y de la economía con gran conocimiento del sector salud.",
  },
  {
    icon: "award",
    title: "+30 años de experiencia",
    body: "Nuestro Director Científico acumula más de 30 años desarrollando estudios técnico-científicos y en gestión de servicios de salud.",
  },
] as const;

/**
 * Servicios de la lámina "Nuestros servicios" del deck (12 líneas).
 * Reemplaza la lista de 9 que publicaba el sitio anterior: esta es más amplia
 * e incorpora líneas que el sitio no mencionaba (RWE, modelos de atención,
 * tableros de control, formación de talento humano).
 */
export const services = [
  {
    title: "Evaluaciones económicas de tecnologías sanitarias",
    icon: "scale",
    description:
      "Evaluaciones parciales y completas: costo-efectividad, costo-utilidad y costo-beneficio para sustentar decisiones de cobertura y adopción.",
  },
  {
    title: "Carga epidemiológica y económica de enfermedad",
    icon: "activity",
    description:
      "Estimación del impacto sanitario y financiero de las enfermedades sobre el sistema de salud y la sociedad.",
  },
  {
    title: "Costos de enfermedades y programas de salud",
    icon: "coins",
    description:
      "Cuantificación de costos directos e indirectos asociados al manejo de enfermedades y a la operación de programas sanitarios.",
  },
  {
    title: "Predicción de riesgo de desenlaces en salud",
    icon: "trending",
    description:
      "Modelos predictivos que anticipan desenlaces clínicos para priorizar intervenciones y poblaciones.",
  },
  {
    title: "Estudios de evidencia de vida real (RWE)",
    icon: "lineChart",
    description:
      "Medición del desempeño de tecnologías en salud en condiciones de práctica real, retrospectiva y prospectiva.",
  },
  {
    title: "Caracterización poblacional y análisis de situación de salud",
    icon: "users",
    description:
      "Perfiles de morbilidad y mortalidad que describen el estado de salud de una población definida.",
  },
  {
    title: "Modelos y Rutas Integrales de Atención en Salud",
    icon: "route",
    description:
      "Definición de Modelos de Atención Integral en salud y de Rutas Integrales de Atención en Salud (RIAS).",
  },
  {
    title: "Generación de evidencia científica en salud",
    icon: "library",
    description:
      "Diseño de protocolos, revisiones sistemáticas y síntesis de evidencia con métodos reproducibles.",
  },
  {
    title: "Herramientas de eficiencia y transparencia",
    icon: "clipboard",
    description:
      "Notas técnicas y ajustes por perfil epidemiológico de la población asignada.",
  },
  {
    title: "Tableros de control de costos en salud",
    icon: "gauge",
    description:
      "Generación de tableros de costos y seguimiento de la frecuencia de uso de servicios.",
  },
  {
    title: "Publicación de artículos científicos",
    icon: "fileText",
    description:
      "Estructuración, revisión y sometimiento de artículos de investigación científica en salud hasta su publicación.",
  },
  {
    title: "Formación de talento humano",
    icon: "graduation",
    description:
      "Programas para profesionales con interés en salud pública, epidemiología y economía de la salud.",
  },
] as const;

export const history = {
  title: "Nuestra historia",
  paragraphs: [
    "ALZAK Consulting & Research nace en 2015 como una iniciativa de desarrollo de proyectos de consultoría e investigación en las áreas de Economía de la Salud, Salud Pública y Epidemiología.",
    "Fue fundada con el interés de generar insumos importantes para la toma informada de decisiones. De la mano de grandes científicos colombianos con gran experiencia en el sector salud, han consolidado una empresa de gran proyección y reconocimiento en el mercado de consultoría e investigación en Colombia.",
    "La calidad, la puntualidad y el trabajo en equipo son los valores corporativos que representan a ALZAK Consulting & Research.",
  ],
} as const;

/**
 * Líderes según el deck corporativo, que corrige al sitio web en dos puntos:
 * Nelson J. Alvis Zakzuk es Ph.D (c), candidato y no (e), y María Carrasquilla
 * figura como Eco. MSc. Ph.D (c) con el cargo "Líder Modelación Económica".
 * El índice H proviene de la misma lámina.
 */
/*
 * Los enlaces a CvLAC y Google Scholar se tomaron de la ficha de líderes del
 * sitio anterior (alzak.com.co/sobre-nosotros). Cada perfil se abrió para
 * comprobar que el nombre y la afiliación corresponden: en esta familia hay
 * nombres muy parecidos y un homónimo habría pasado desapercibido.
 *
 * Los índices H se tomaron de Google Scholar el 19 de agosto de 2026 y NO del
 * deck corporativo, que se había quedado corto en los cuatro casos (decía 99
 * para Alvis Guzmán frente a los 120 de Scholar). Como cada ficha enlaza ahora
 * al perfil, una cifra desfasada se notaría a un clic. Conviene revisarlos cada
 * cierto tiempo: Scholar los recalcula solo.
 */
export const leaders = [
  {
    firstName: "Nelson",
    lastName: "Alvis Guzmán",
    credentials: "MD. MSc. Ph.D",
    role: "Director científico",
    hIndex: 120,
    photo: "/team/nelson-alvis-guzman-2026.webp",
    cvlac:
      "https://scienti.minciencias.gov.co/cvlac/visualizador/generarCurriculoCv.do?cod_rh=0000141429",
    scholar: "https://scholar.google.com/citations?user=PkCYFaYAAAAJ&hl=es",
  },
  {
    firstName: "Josefina",
    lastName: "Zakzuk Sierra",
    credentials: "MD. Ph.D",
    role: "Asesora Clínica y Metodológica",
    hIndex: 27,
    photo: "/team/josefina-zakzuk-sierra-2026.webp",
    cvlac:
      "https://scienti.minciencias.gov.co/cvlac/visualizador/generarCurriculoCv.do?cod_rh=0000615072",
    scholar: "https://scholar.google.com/citations?user=4lp0wsoAAAAJ&hl=es",
  },
  {
    firstName: "Nelson J.",
    lastName: "Alvis Zakzuk",
    credentials: "Eco. MSc. Ph.D (c)",
    role: "Gerente General",
    hIndex: 37,
    photo: "/team/nelson-jose-alvis-zakzuk-2026.webp",
    cvlac:
      "https://scienti.minciencias.gov.co/cvlac/visualizador/generarCurriculoCv.do?cod_rh=0001348573",
    scholar: "https://scholar.google.com/citations?user=Paic_C8AAAAJ&hl=es",
  },
  {
    firstName: "María",
    lastName: "Carrasquilla S.",
    credentials: "Eco. MSc. Ph.D (c)",
    role: "Líder Modelación Económica",
    hIndex: 8,
    photo: "/team/maria-carrasquilla-sotomayor-2026.webp",
    cvlac:
      "https://scienti.minciencias.gov.co/cvlac/visualizador/generarCurriculoCv.do?cod_rh=0001348680",
    scholar: "https://scholar.google.com/citations?user=KmfhC5sAAAAJ&hl=es",
  },
] as const;

/** Lámina "Hemos trabajado con" del deck: 16 compañías. */
export const clients = [
  { name: "Bayer", logo: "/logos/bayer.png" },
  { name: "Sanofi", logo: "/logos/sanofi.png" },
  { name: "Novo Nordisk", logo: "/logos/novo-nordisk.png" },
  { name: "MSD", logo: "/logos/msd.png" },
  { name: "Janssen", logo: "/logos/janssen.png" },
  { name: "Novartis", logo: "/logos/novartis.png" },
  { name: "Servier", logo: "/logos/servier.png" },
  { name: "AbbVie", logo: "/logos/abbvie.png" },
  { name: "Pfizer", logo: "/logos/pfizer.png" },
  { name: "Amgen", logo: "/logos/amgen.png" },
  { name: "Biogen", logo: "/logos/biogen.png" },
  { name: "Merck", logo: "/logos/merck.png" },
  { name: "GSK", logo: "/logos/gsk.png" },
  { name: "Bristol Myers Squibb", logo: "/logos/bristol-myers-squibb.png" },
  { name: "Adium", logo: "/logos/adium.png" },
  { name: "Biopas Laboratoires", logo: "/logos/biopas.png" },
] as const;

export const quality = {
  /**
   * La página /calidad está apagada hasta que se defina su contenido (pedido
   * de Carlos, 2026-10-22). Con `false` responde 404, sale del sitemap y los
   * enlaces del menú y del sello llevan a la sección de calidad de la portada.
   * Para publicarla basta con cambiar esto a `true`.
   */
  publicada: false as boolean,
  title: "Sistema de Gestión de Calidad",
  paragraphs: [
    "ALZAK Consulting & Research es una empresa 100% colombiana que nace con el propósito de desarrollar proyectos de consultoría e investigación en las áreas de salud pública, economía de la salud y epidemiología. Cuenta con experiencia en el desarrollo de proyectos en el mercado nacional y tiene proyectado crecer a nivel internacional.",
    "La satisfacción de las necesidades y expectativas de sus clientes y demás stakeholders es uno de los pilares que fundamenta a la compañía, razón por la cual en marzo de 2021 optó por implementar su Sistema de Gestión de Calidad bajo lo establecido en la norma ISO 9001:2015. Bajo este estándar, el cual se basa en la satisfacción del cliente, la gestión del riesgo, el enfoque basado en procesos y la mejora continua, obtuvo el 27 de septiembre de 2021 la certificación de parte de Bureau Veritas para la prestación de los servicios de consultoría e investigación en salud pública, economía de la salud y epidemiología.",
    "Posterior a esto, ALZAK ha venido cumpliendo con todas las actividades requeridas en auditorías de seguimiento y recertificación, y mantiene activa su certificación de calidad.",
    "Con esta certificación, ALZAK Consulting & Research se convierte en una de las primeras compañías que desarrolla proyectos de consultoría e investigación de la región en obtener este reconocimiento.",
  ],
  pillars: [
    "Satisfacción del cliente",
    "Gestión del riesgo",
    "Enfoque basado en procesos",
    "Mejora continua",
  ],
  certificate: {
    // Sello sin fondo, con transparencia real. Se sirve el WebP (16 KB); el PNG
    // del mismo nombre queda disponible para firmas de correo y documentos.
    image: "/cert-iso9001-bureau-veritas.webp",
    alt: "Certificado ISO 9001:2015 otorgado por Bureau Veritas a ALZAK GROUP S.A.S.",
  },
  /*
   * `cover` es la primera página del propio PDF, renderizada con pdftoppm y
   * guardada en /docs/previews. Alimenta la tarjeta que se despliega al pasar
   * por encima del nombre, al modo de la vista previa de un enlace.
   *
   * CAL-POL-002 va SIN portada a propósito, no por olvido: el archivo que hay en
   * /docs con ese nombre no es un PDF, es una página «404 Not Found» de
   * alzak.com.co guardada con extensión .pdf (102 KB de HTML). No se puede
   * renderizar su primera página porque no tiene ninguna. Hace falta el PDF real.
   */
  documents: [
    {
      code: "EST-POL-001",
      title: "Política del Sistema Integrado de gestión",
      href: "/docs/EST-POL-001-politica-sistema-integrado-gestion.pdf",
      cover: "/docs/previews/EST-POL-001.webp",
      pages: 1,
    },
    {
      code: "EST-OBJ-001",
      title: "Objetivos de Calidad",
      href: "/docs/EST-OBJ-001-objetivos-de-calidad.pdf",
      cover: "/docs/previews/EST-OBJ-001.webp",
      pages: 2,
    },
    {
      code: "CAL-POL-002",
      title: "Política de seguridad y privacidad de la información",
      href: "/docs/CAL-POL-002-politica-seguridad-privacidad-informacion.pdf",
      cover: null,
      pages: null,
    },
  ],
} as const;

export const brand = {
  logo: {
    /** Principal a color, para fondos claros. */
    color: "/brand/logo-alzak.png",
    /** Blanco, para fondos oscuros. */
    white: "/brand/logo-alzak-blanco.png",
    /** Proporción común de las versiones oficiales (ancho / alto). */
    aspect: { width: 1200, height: 433 },
  },
} as const;

export const contact = {
  title: "Escríbanos",
  subtitle: "Ingrese sus datos y envíenos un mensaje. Pronto nos pondremos en contacto.",
  /*
   * Solo el móvil. El fijo (+57) 605-643-6819 se retiró a petición del cliente.
   * Todo lo que muestra teléfonos mapea sobre este array (pie de página, sección
   * de contacto y los datos estructurados de Organization), así que quitarlo de
   * aquí lo elimina de los tres a la vez. El botón de WhatsApp usa `phones[0]`,
   * que sigue siendo el móvil.
   */
  // Desde el 2026-10-22 se publica el 318 (pie, contacto y datos estructurados).
  phones: ["(+57) 318-945-3297"],
  /**
   * Número del botón flotante de WhatsApp. Va aparte de `phones` desde el
   * 2026-10-22: Carlos pidió que WhatsApp apunte al 318, sin cambiar el
   * teléfono que se publica en el pie y en la sección de contacto.
   */
  whatsapp: "(+57) 318-945-3297",
  email: "info@alzak.com.co",
  city: "Cartagena de Indias, Colombia",
  social: [
    { network: "LinkedIn", href: "https://www.linkedin.com/company/alzak-consulting-research/" },
    { network: "Facebook", href: "https://www.facebook.com/alzakconsulting" },
    { network: "Twitter", href: "https://twitter.com/alzakconsulting" },
  ],
} as const;

/**
 * Página de servicio de la calculadora de riesgo de cáncer de pulmón.
 *
 * Origen de los datos: las apps Shiny de CAPULMON (`CLIENTES CAPULMON/`), en
 * particular `modules/risk_ca_pulmon.py`, `static/creditos.md` y
 * `static/instrucciones.md`. Las cifras y referencias no se redondean ni se
 * reinterpretan aquí: son las que sustentan el modelo en producción.
 */
export const lungCalculator = {
  /**
   * Página apagada a pedido de Carlos (2026-10-28) hasta validar el despliegue:
   * responde 404, sale del sitemap y del menú. Para publicarla, `true`.
   */
  publicada: false as boolean,
  slug: "/calculadora-cancer-pulmon",
  navLabel: "Calculadora CaP",
  eyebrow: "Producto de investigación",
  title: "Calculadora de riesgo de cáncer de pulmón",
  /** El titular se parte para resaltar sólo la segunda mitad. Ver `.marker`. */
  titleLead: "Calculadora de ",
  titleHighlight: "riesgo de cáncer de pulmón",
  lead: "Estima la probabilidad individual de desarrollar cáncer de pulmón en los próximos 6 años, clasifica el riesgo y devuelve la conducta recomendada. Modelo PLCOm2012noRace extendido con exposición ambiental y ocupacional del contexto colombiano.",
  metaDescription:
    "Herramienta de tamizaje basada en el modelo PLCOm2012noRace extendido con riesgo ambiental y ocupacional. Estima la probabilidad de cáncer de pulmón a 6 años y orienta la remisión a programas de detección temprana.",

  /** Cifras de cabecera. Todas verificables contra el código del modelo. */
  stats: [
    { value: "6", label: "Años de horizonte de predicción" },
    { value: "16", label: "Factores de riesgo evaluados" },
    { value: "3", label: "Niveles de clasificación y conducta" },
    { value: "5", label: "Implementaciones institucionales" },
  ],

  /** Qué entrega la herramienta. */
  estimates: [
    {
      icon: "percent",
      title: "Probabilidad a 6 años",
      body: "Un valor continuo, no una casilla de elegible/no elegible. El modelo logístico devuelve la probabilidad individual de desarrollar cáncer de pulmón en los próximos seis años.",
    },
    {
      icon: "layers",
      title: "Clasificación del riesgo",
      body: "Bajo, moderado o alto, contra umbrales distintos según la persona sea fumadora activa o no. El modelo se construyó en cohortes de fumadores, así que en no fumadores la escala se ajusta.",
    },
    {
      icon: "route",
      title: "Conducta recomendada",
      body: "Cada nivel resuelve en una acción concreta: sin seguimiento, evaluación anual con medicina general, o remisión al programa de detección temprana.",
    },
    {
      icon: "database",
      title: "Registro poblacional",
      body: "Las implementaciones persisten cada tamizaje, de modo que la institución acumula una base de riesgo poblacional además del resultado individual.",
    },
  ],

  /** Los 16 factores, agrupados como los ve el modelo. */
  variableGroups: [
    {
      art: "clinico",
      title: "Demográficos y clínicos",
      items: [
        "Edad (centrada en 62 años)",
        "Sexo biológico",
        "EPOC diagnosticada",
        "Antecedente personal de cáncer",
        "Antecedente familiar de cáncer de pulmón",
      ],
    },
    {
      art: "tabaquismo",
      title: "Tabaquismo",
      items: [
        "Condición de fumador activo",
        "Años fumando",
        "Cigarrillos por día (relación no lineal)",
        "Tabaquismo pasivo y sus años",
      ],
    },
    {
      art: "ambiental",
      title: "Exposición ambiental",
      items: [
        "Humo de biomasa en interiores (HAP)",
        "Años de exposición a biomasa",
      ],
    },
    {
      art: "ocupacional",
      title: "Exposición ocupacional",
      items: [
        "Asbesto: años y edad de inicio",
        "Emisiones diésel: años y edad de inicio",
        "Pinturas: años y edad de inicio",
      ],
    },
  ],

  /** Bibliografía íntegra de `static/creditos.md`. */
  references: [
    {
      cite: "National Comprehensive Cancer Network. Clinical Practice Guidelines in Oncology for Lung Cancer Screening, Version 2.2024.",
      topic: "Guía de tamizaje",
    },
    {
      cite: "Tammemägi MC, Church TR, Hocking WG, et al. Evaluation of the Lung Cancer Risks at Which to Screen Ever- and Never-Smokers: Screening Rules Applied to the PLCO and NLST Cohorts. PLOS Medicine. 2014;11(12):e1001764.",
      topic: "Selección por riesgo",
      url: "https://doi.org/10.1371/journal.pmed.1001764",
    },
    {
      cite: "Office on Smoking and Health (US). The Health Consequences of Involuntary Exposure to Tobacco Smoke: A Report of the Surgeon General. Cap. 7, Cancer Among Adults from Exposure to Secondhand Smoke. CDC; 2006.",
      topic: "Tabaquismo pasivo",
      url: "https://www.ncbi.nlm.nih.gov/books/NBK44330/",
    },
    {
      cite: "Chen LS, Baker T, Hung RJ, et al. Genetic risk can be decreased: Quitting smoking decreases and delays lung cancer for smokers with high and low CHRNA5 risk genotypes - A meta-analysis. EBioMedicine. 2016;11:219-226.",
      topic: "Cesación y riesgo",
      url: "https://www.ncbi.nlm.nih.gov/pubmed/27543155",
    },
    {
      cite: "O'Dwyer E, Halpenny DF, Ginsberg MS. Lung cancer screening in patients with previous malignancy: Is this cohort at increased risk for malignancy? European Radiology. 2021;31:458-467.",
      topic: "Antecedente de cáncer",
      url: "https://www.ncbi.nlm.nih.gov/pubmed/32728771",
    },
    {
      cite: "Yang IA, Holloway JW, Fong KM. Genetic susceptibility to lung cancer and co-morbidities. Journal of Thoracic Disease. 2013;5(Suppl 5):S454-462.",
      topic: "EPOC y comorbilidad",
      url: "https://www.ncbi.nlm.nih.gov/pubmed/24163739",
    },
    {
      cite: "Raspanti GA, Hashibe M, Siwakoti B, et al. Household Air Pollution and Lung Cancer Risk among Never-Smokers in Nepal. Environmental Research. 2016;147:141-145.",
      topic: "Humo de biomasa",
      url: "https://doi.org/10.1016/j.envres.2016.02.008",
    },
    {
      cite: "Nielsen LS, Bælum J, Rasmussen J, et al. Occupational asbestos exposure and lung cancer - A systematic review of the literature. Archives of Environmental & Occupational Health. 2014;69(4):191-206.",
      topic: "Asbesto",
    },
    {
      cite: "Sistema de Información sobre la Exposición Ocupacional a Agentes Carcinógenos para Colombia (CAREX Colombia). Fondo de Riesgos Laborales; 2012.",
      topic: "Contexto colombiano",
      url: "https://www.fondoriesgoslaborales.gov.co/documents/publicaciones/guias/Colombia%20CAREX.pdf",
    },
    {
      cite: "Brey C, Consonni D, Sarquis LMM, Miranda FMDa. Lung cancer and occupational exposure: hospital-based case-control study. Revista Gaúcha de Enfermagem. 2022;43:e20210043.",
      topic: "Exposición ocupacional",
    },
    {
      cite: "Starke KR, Bolm-Audorff U, Reissig D, et al. Dose-response-relationship between occupational exposure to diesel engine emissions and lung cancer risk: A systematic review and meta-analysis. International Journal of Hygiene and Environmental Health. 2024;256:114299.",
      topic: "Emisiones diésel",
    },
  ],

  /**
   * Aviso obligatorio, tomado literal de `static/instrucciones.md`. Se parte en
   * dos para poder destacar la segunda frase, que es la que delimita el alcance
   * clínico; unidas dicen exactamente lo mismo que el original.
   */
  disclaimer: {
    lead: "Esto es solo una herramienta; úsela como una guía.",
    emphasis: "No es una prueba válida para diagnosticar cáncer de pulmón.",
  },

  cta: {
    title: "¿Quiere implementar el tamizaje por riesgo en su institución?",
    body: "Adaptamos la calculadora a la identidad y los flujos de su organización, con tablero de seguimiento de la recolección.",
    label: "Hablemos del proyecto",
  },
} as const;


/**
 * Acceso al aplicativo clínico.
 *
 * NO hay selector de institución, y es deliberado. Hoy cada institución entra
 * por su propia dirección y su base de datos va fijada en el despliegue, así que
 * nadie ve la lista de clientes. Poner aqui un desplegable de empresas
 * publicaría esa cartera a cualquiera que abra la página. Cuando el portal
 * unificado exista, el inquilino debe resolverse desde el host o desde la
 * identidad del usuario, nunca pidiéndoselo.
 */
export const access = {
  /**
   * Apagado a pedido de Carlos (2026-10-28) hasta validar el despliegue: sin
   * botón en la barra ni en el hero, y /acceso responde 404. El portal sigue
   * entrando con la clave compartida del equipo. Para publicarlo, `true`.
   */
  publicado: false as boolean,
  navLabel: "Acceder al aplicativo",
  href: "/acceso",
  eyebrow: "Acceso institucional",
  title: "Ingrese al aplicativo",
  lead: "Este acceso es para el personal de salud de las instituciones que tienen la calculadora desplegada. Si usted es paciente, su institución le indicará cómo realizar el tamizaje.",
  fields: {
    /*
     * Un solo campo para las dos formas de entrar: el correo (cuentas de la
     * plataforma) o el usuario de la aplicación anterior, que al validarse
     * pasa por el puente a correo (/acceso/migrar).
     */
    user: { label: "Correo o usuario", placeholder: "nombre@institucion.com o su usuario" },
    password: { label: "Contraseña", placeholder: "Su contraseña" },
  },
  submit: "Ingresar",
  forgot: "¿Olvidó su contraseña?",
  /** Ruta de la recuperación por correo. */
  forgotHref: "/acceso/recuperar",
  back: "Volver a la calculadora",

  /**
   * Panel de marca que acompaña al formulario. Tres datos verificables y nada
   * más: en una pantalla de contraseña el texto de venta estorba, lo que suma
   * es confirmar qué aplicativo es, qué modelo usa y cómo se cuidan los datos.
   */
  panel: {
    eyebrow: "Aplicativo CAPULMON",
    title: "Calculadora de riesgo de cáncer de pulmón",
    lead: "Herramienta de tamizaje para el personal de salud de las instituciones aliadas.",
    facts: [
      { label: "Modelo PLCOm2012", detail: "Riesgo a 6 años, ajustado por exposición ambiental y ocupacional" },
      { label: "Ley 1581 de 2012", detail: "Datos clínicos protegidos en la base de cada institución" },
      { label: "ISO 9001:2015", detail: "Servicio certificado por Bureau Veritas" },
    ],
  },

  /**
   * El portal aún no autentica. Se dice de forma explícita en lugar de simular
   * un ingreso: un formulario que aparenta funcionar y no funciona invita a la
   * gente a teclear su contraseña real sin que haya nada al otro lado.
   */
  notice: {
    title: "El portal unificado está en implementación",
    body: "Por ahora cada institución ingresa por el enlace que le fue compartido. Si no lo tiene a mano, escriba a soporte y se lo reenviamos.",
  },

  /**
   * Firma de autoría al pie del panel de marca.
   *
   * El texto sale del aviso que ya llevan las apps de CAPULMON en su pestaña de
   * créditos: "Copyright © 2024 propiedad de ALZAK Consulting & Research,
   * Cartagena de Indias, 130001, Colombia. Todos los derechos reservados." Se
   * mantiene el año 2024 porque es el de creación del desarrollo, no el actual.
   *
   * Se usa © y NO ®. El círculo-R afirma que la marca está registrada ante la
   * autoridad competente; si no lo está, usarlo es una afirmación falsa. En
   * cuanto haya constancia del registro ante la SIC, se cambia.
   */
  credit: {
    product: "RiskApp Pulmón",
    line: "Un desarrollo de ALZAK Consulting & Research",
    copyright: "Copyright © 2024 ALZAK Consulting & Research",
    place: "Cartagena de Indias, Colombia",
    rights: "Todos los derechos reservados",
  },

  /** Aviso de tratamiento de datos. Ley 1581 de 2012. */
  habeas: {
    title: "Tratamiento de datos personales",
    body: "Al ingresar usted acepta el tratamiento de sus datos conforme a la Ley 1581 de 2012 y a nuestra Política de Seguridad y Privacidad de la Información. Los datos clínicos que registre se almacenan en la base de su institución, se usan únicamente para el tamizaje de riesgo y no se comparten con terceros.",
    rights:
      "Usted puede conocer, actualizar, rectificar y solicitar la supresión de sus datos, así como revocar la autorización otorgada.",
    linkLabel: "Política de privacidad",
    linkHref: "/privacidad",
  },
} as const;

export const navigation = [
  { label: "Inicio", href: "/" },
  { label: "Nosotros", href: "/#nosotros" },
  { label: "Servicios", href: "/#servicios" },
  { label: "Equipo", href: "/#lideres" },
  // Mientras la página /calidad esté apagada (quality.publicada), lleva a la sección de la portada.
  { label: "Calidad", href: "/#calidad" },
  { label: "Contáctenos", href: "/#contacto" },
  // El último elemento es el botón destacado de la barra (ver Navigation).
  { label: "Calculadora CaP", href: "/calculadora-cancer-pulmon" },
] as const;

/** El menú sin la calculadora mientras su página esté apagada (lungCalculator.publicada). */
export const navegacionVisible = navigation.filter(
  (item) => lungCalculator.publicada || item.href !== lungCalculator.slug,
);
