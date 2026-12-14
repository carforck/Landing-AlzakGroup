"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Pencil,
  Printer,
  RotateCcw,
  Save,
  Table2,
} from "lucide-react";
import { BLOQUES, DETALLE, edadDesde, esquemaEncuesta, num, SI_NO, TIPOS_DOC, type ClaveSiNo } from "../../lib/encuesta";
import { calcularRiesgoCaPulmon, type ClaseRiesgo, type ResultadoRiesgo } from "../../lib/lung-risk";
import { DIVIPOLA } from "../../lib/divipola";
import { guardar } from "../../../app/portal/[empresa]/encuesta/actions";

/**
 * Encuesta de tamizaje, con el mismo flujo de las apps de Shiny:
 * diligenciar → «Calcular riesgo» → nivel, probabilidad y recomendación →
 * «Guardar registro» o «Nueva encuesta».
 *
 * La presentación va por pasos (datos, los tres bloques de BLOQUES y una
 * revisión final) para que en el celular no haya que recorrer una página de
 * veinte preguntas. Las preguntas, la validación (esquemaEncuesta), el cálculo
 * y el guardado son exactamente los de antes: sólo cambia la interacción.
 *
 * El cálculo corre aquí, en el navegador, con el mismo modelo que Shiny
 * (lung-risk.ts, verificado contra risk_ca_pulmon.py en 5.000 casos sin una
 * sola diferencia de clase). Al guardar, el servidor valida y recalcula todo.
 *
 * Guardar sólo está disponible donde la base admite escritura (hoy, la demo).
 * En las empresas reales el botón se muestra desactivado y lo explica.
 *
 * Nada de lo que se teclea se guarda en localStorage ni sessionStorage: son
 * datos de salud y los equipos de las sedes suelen ser compartidos.
 */

type Campos = Record<string, string>;
const VACIO: Campos = {};

const campo =
  "h-11 w-full rounded-lg border bg-surface px-3 text-base text-heading outline-none transition-colors focus:border-[var(--t-primario)] focus:ring-2 focus:ring-[var(--t-primario)]/20 sm:text-sm";

/**
 * Enunciado corto para las preguntas largas. El texto oficial sigue siendo el
 * de SI_NO: es el `legend` del grupo (lo que leen los lectores de pantalla) y
 * se despliega completo con el botón. El resumen sólo ayuda a escanear.
 */
const RESUMEN: Partial<Record<ClaveSiNo, { corto: string; boton: string }>> = {
  ca_ant: { corto: "¿Ha sido diagnosticado con linfomas u otros cánceres relacionados con el tabaquismo?", boton: "Ver texto completo" },
  hap: { corto: "¿Está expuesto a diario a humo de leña, carbón o quema de basura?", boton: "Ver ejemplos" },
  asbesto: { corto: "¿Ha trabajado expuesto al asbesto?", boton: "Ver ejemplos" },
  diesel: { corto: "¿Ha trabajado expuesto al humo de diésel?", boton: "Ver ejemplos" },
  pintura: { corto: "¿Ha trabajado con pinturas, disolventes o químicos para pintar?", boton: "Ver texto completo" },
};

/**
 * Valores válidos de relleno para validar las reglas cruzadas antes de que la
 * encuesta esté completa (ver `validar`). Nunca se guardan ni se muestran.
 * La fecha da 60 años, dentro del protocolo de todas las empresas.
 */
const RELLENO: Campos = {
  nombre: "x",
  apellido: "x",
  tipo_doc: TIPOS_DOC[0].codigo,
  documento: "000",
  fecha_nac: `${new Date().getFullYear() - 61}-01-01`,
  sexo: "M",
  departamento: "x",
  municipio: "x",
  ...Object.fromEntries(Object.keys(SI_NO).map((k) => [k, "No"])),
};

const SIN_RESPONDER: Campos = Object.fromEntries(Object.keys(RELLENO).map((k) => [k, ""]));

const PASOS = [
  { titulo: "Datos personales", corto: "Datos" },
  { titulo: BLOQUES[0].titulo, corto: "Antecedentes" },
  { titulo: BLOQUES[1].titulo, corto: "Hábitos" },
  { titulo: BLOQUES[2].titulo, corto: "Riesgos" },
  { titulo: "Revisión", corto: "Revisión" },
] as const;
const REVISION = PASOS.length - 1;

/** Preguntas de detalle que abre un «Sí», en el orden en que se definieron. */
const detallesDe = (k: ClaveSiNo) =>
  Object.entries(DETALLE)
    .filter(([, d]) => d.depende === k)
    .map(([dk]) => dk);

const COLOR: Record<ClaseRiesgo, { fuerte: string; suave: string; texto: string }> = {
  "Riesgo bajo": { fuerte: "bg-riesgo-bajo", suave: "bg-riesgo-bajo-suave", texto: "text-riesgo-bajo" },
  "Riesgo moderado": { fuerte: "bg-riesgo-moderado", suave: "bg-riesgo-moderado-suave", texto: "text-riesgo-moderado" },
  "Riesgo alto": { fuerte: "bg-riesgo-alto", suave: "bg-riesgo-alto-suave", texto: "text-riesgo-alto" },
};
const NIVELES: ClaseRiesgo[] = ["Riesgo bajo", "Riesgo moderado", "Riesgo alto"];

/** Desplazamiento suave salvo que el sistema pida reducir el movimiento. */
const movimiento = (): ScrollBehavior =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

export function FormEncuesta({
  slug,
  empresa,
  edadMin,
  geografia,
  escritura,
}: {
  slug: string;
  empresa: string;
  edadMin: number;
  geografia: boolean;
  escritura: boolean;
}) {
  const [v, setV] = useState<Campos>(VACIO);
  const [paso, setPaso] = useState(0);
  // Campos cuyo error ya se puede mostrar: los que el usuario dejó (blur),
  // los de elección inmediata y todos los de un paso al pulsar «Siguiente».
  // Así no aparece «obligatorio» en rojo antes de que la persona escriba.
  const [revisados, setRevisados] = useState<Set<string>>(() => new Set());
  // Errores que devuelve el servidor al guardar; mandan sobre los del cliente.
  const [errServidor, setErrServidor] = useState<Record<string, string>>({});
  const [expandidos, setExpandidos] = useState<Set<ClaveSiNo>>(() => new Set());
  const [docFiltrado, setDocFiltrado] = useState(false);
  const [resultado, setResultado] = useState<ResultadoRiesgo | null>(null);
  const [guardado, setGuardado] = useState<{ fecha: string } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const raiz = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const montado = useRef(false);

  const esquema = useMemo(() => esquemaEncuesta({ edadMin, geografia }), [edadMin, geografia]);
  const edad = v.fecha_nac ? edadDesde(v.fecha_nac) : null;
  const municipios = DIVIPOLA.find((d) => d.valor === v.departamento)?.municipios ?? [];

  const validar = (datos: Campos) => {
    // Los campos que nunca se tocaron no existen en `v`; como cadena vacía, Zod
    // da «Este campo es obligatorio» en vez de su mensaje técnico en inglés.
    // Sólo afecta al mensaje: lo que se envía al guardar sigue siendo `v`.
    const r = esquema.safeParse({ ...SIN_RESPONDER, ...datos });
    const e: Record<string, string> = {};
    if (r.success) return { ok: true, e };
    for (const i of r.error.issues) e[String(i.path[0])] ??= i.message;
    // Zod no corre las reglas cruzadas (superRefine: rango de edad, preguntas
    // de detalle, edad de inicio) mientras falte o falle algún campo básico.
    // Para poder avisarlas paso a paso, se repite la validación poniendo un
    // valor válido de relleno sólo en esos campos y se suman los errores que
    // aparezcan. `ok` sigue siendo el resultado real del esquema.
    const relleno = { ...SIN_RESPONDER, ...datos };
    for (const k of Object.keys(e)) if (k in RELLENO) relleno[k] = RELLENO[k];
    const r2 = esquema.safeParse(relleno);
    if (!r2.success) for (const i of r2.error.issues) if (!(String(i.path[0]) in e && String(i.path[0]) in RELLENO)) e[String(i.path[0])] ??= i.message;
    return { ok: false, e };
  };
  // Se valida siempre el formulario entero con el mismo esquema que usa el
  // servidor; cada paso sólo mira los errores de sus campos.
  const errores = useMemo(() => validar(v).e, [v, esquema]); // eslint-disable-line react-hooks/exhaustive-deps

  const personales = useMemo(
    () => ["nombre", "apellido", "tipo_doc", "documento", "fecha_nac", "sexo", ...(geografia ? ["departamento", "municipio"] : [])],
    [geografia],
  );

  /** Campos obligatorios de un paso con las respuestas dadas (los detalles sólo si su pregunta es «Sí»). */
  const clavesPaso = (i: number, datos: Campos): string[] => {
    if (i === 0) return personales;
    const b = BLOQUES[i - 1];
    if (!b) return [];
    return b.preguntas.flatMap((k) => [k, ...(datos[k] === "Sí" ? detallesDe(k) : [])]);
  };
  const pasoValido = (i: number) => clavesPaso(i, v).every((k) => !errores[k] && !errServidor[k]);
  // Hacia atrás siempre; hacia adelante sólo si todo lo anterior está completo.
  const alcanzable = (i: number) => i <= paso || Array.from({ length: i }, (_, j) => j).every(pasoValido);

  const requeridos = [0, 1, 2, 3].flatMap((i) => clavesPaso(i, v));
  const respondidas = requeridos.filter((k) => (v[k] ?? "").trim() !== "").length;

  const errVisible = (k: string) => errServidor[k] ?? (revisados.has(k) ? errores[k] : undefined);
  const marcar = (...ks: string[]) => setRevisados((prev) => new Set([...prev, ...ks]));

  // Al cambiar de paso, el foco va al título del paso: el lector de pantalla
  // anuncia dónde está y el teclado sigue desde arriba. No en el primer render.
  useEffect(() => {
    if (!montado.current) {
      montado.current = true;
      return;
    }
    raiz.current?.scrollIntoView({ behavior: movimiento(), block: "start" });
    titulo.current?.focus({ preventScroll: true });
  }, [paso, resultado]);

  const enfocarCampo = (k: string) =>
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-campo="${k}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: movimiento(), block: "center" });
      (el.querySelector<HTMLElement>("input, select") ?? el).focus({ preventScroll: true });
    });

  /** Lleva a la siguiente pregunta sin responder del paso (o a «Siguiente» si ya no quedan). */
  const avanzarDesde = (k: ClaveSiNo, datos: Campos, conTeclado: boolean) => {
    const b = BLOQUES[paso - 1];
    if (!b) return;
    requestAnimationFrame(() => {
      // Un «Sí» con preguntas de detalle: lo siguiente es contestarlas, no saltar.
      if (datos[k] === "Sí" && detallesDe(k).length) {
        if (conTeclado) document.querySelector<HTMLElement>(`[data-campo="${detallesDe(k)[0]}"] input`)?.focus();
        return;
      }
      const preguntas = b.preguntas as readonly ClaveSiNo[];
      const i = preguntas.indexOf(k);
      const prox = [...preguntas.slice(i + 1), ...preguntas.slice(0, i)].find((q) => !datos[q]);
      if (!prox) {
        if (conTeclado) document.getElementById("encuesta-siguiente")?.focus();
        return;
      }
      const el = document.querySelector<HTMLElement>(`[data-campo="${prox}"]`);
      el?.scrollIntoView({ behavior: movimiento(), block: "center" });
      if (conTeclado) el?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
    });
  };

  const poner = (k: string, valor: string) => {
    const siguiente = { ...v, [k]: valor };
    if (k === "departamento") siguiente.municipio = "";
    if (errServidor[k])
      setErrServidor((prev) => {
        const resto = { ...prev };
        delete resto[k];
        return resto;
      });
    // Igual que Shiny: quien ya tiene cáncer de pulmón no puede seguir.
    if (k === "ca_pulmon" && valor === "Sí") {
      setAviso("Esta herramienta sólo permite calcular el riesgo en personas sin diagnóstico de cáncer de pulmón. Por favor revise antes de continuar.");
      siguiente.ca_pulmon = "";
    }
    setV(siguiente);
    // La fecha se valida en cuanto tiene un año completo (el campo de fecha
    // dispara cambios mientras se teclea el año, y «0019» no es un error real).
    if (k === "fecha_nac" && /^(19|20)\d{2}-/.test(valor)) marcar(k);
    if (["tipo_doc", "sexo", "departamento", "municipio"].includes(k) || k in SI_NO) marcar(k);
    return siguiente;
  };

  const responder = (k: ClaveSiNo, op: "Sí" | "No", conTeclado: boolean) => {
    const datos = poner(k, op);
    if (datos[k]) avanzarDesde(k, datos, conTeclado);
  };

  const irA = (i: number) => setPaso(Math.max(0, Math.min(REVISION, i)));

  const siguientePaso = () => {
    const ks = clavesPaso(paso, v);
    marcar(...ks);
    const fallo = ks.find((k) => errores[k] || errServidor[k]);
    if (fallo) enfocarCampo(fallo);
    else irA(paso + 1);
  };

  const irAPasoIndicado = (i: number) => {
    if (i <= paso) return irA(i);
    // Si algún paso anterior está incompleto, se queda en el primero de ellos.
    const pendiente = Array.from({ length: i }, (_, j) => j).find((j) => !pasoValido(j));
    if (pendiente === undefined) irA(i);
  };

  const calcular = () => {
    const { ok, e } = validar(v);
    marcar(...Object.keys(e));
    if (!ok) {
      const destino = [0, 1, 2, 3].find((i) => clavesPaso(i, v).some((k) => e[k])) ?? 0;
      irA(destino);
      const primero = clavesPaso(destino, v).find((k) => e[k]);
      if (primero) setTimeout(() => enfocarCampo(primero), 50);
      return;
    }
    const s = (k: string) => v[k] === "Sí";
    setResultado(
      calcularRiesgoCaPulmon({
        edad: edad ?? 0,
        sexo: v.sexo as "M" | "F",
        epoc: s("epoc"),
        caAnt: s("ca_ant"),
        caPulmonFam: s("ca_pulmon_fam"),
        fumador: s("fumador"),
        fumadorYear: num(v.fumador_year),
        nCigarrillosDia: num(v.n_cigarrillos_dia),
        fumadorPasivo: s("fumador_pasivo"),
        fumadorPasivoYear: num(v.fumador_pasivo_year),
        hap: s("hap"),
        hapYear: num(v.hap_year),
        asbesto: s("asbesto"),
        asbestoYear: num(v.asbesto_year),
        edadInicioAsbesto: num(v.edad_inicio_asbesto),
        diesel: s("diesel"),
        dieselYear: num(v.diesel_year),
        edadInicioDiesel: num(v.edad_inicio_diesel),
        pintura: s("pintura"),
        pinturaYear: num(v.pintura_year),
        edadInicioPintura: num(v.edad_inicio_pintura),
      }),
    );
    setGuardado(null);
    setErrorGuardar(null);
  };

  const guardarRegistro = () =>
    iniciar(async () => {
      if (guardado) return; // Shiny también impide guardar dos veces el mismo cálculo.
      const r = await guardar(slug, v);
      if (r.ok) setGuardado({ fecha: r.fecha });
      else {
        setErrorGuardar(r.error);
        if (r.campos) setErrServidor(r.campos);
      }
    });

  /** Vuelve del resultado a la encuesta (al primer paso con error, si el servidor marcó alguno). */
  const corregir = () => {
    const destino = [0, 1, 2, 3].find((i) => clavesPaso(i, v).some((k) => errServidor[k])) ?? REVISION;
    setResultado(null);
    irA(destino);
  };

  const nuevo = () => {
    setV(VACIO);
    setRevisados(new Set());
    setErrServidor({});
    setExpandidos(new Set());
    setDocFiltrado(false);
    setResultado(null);
    setGuardado(null);
    setErrorGuardar(null);
    setPaso(0);
  };

  /* ------------------------------------------------------------------ */
  /* Piezas de formulario                                                */
  /* ------------------------------------------------------------------ */

  const err = (k: string) =>
    errVisible(k) ? (
      <p id={`err-${k}`} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-riesgo-alto sm:text-xs">
        <AlertTriangle className="mt-px size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
        {errVisible(k)}
      </p>
    ) : null;
  const borde = (k: string) => (errVisible(k) ? "border-riesgo-alto" : "border-hairline");
  const a11y = (k: string, ayuda?: string) => ({
    "aria-invalid": errVisible(k) ? true : undefined,
    "aria-describedby": [errVisible(k) ? `err-${k}` : null, ayuda].filter(Boolean).join(" ") || undefined,
  });

  /**
   * Control segmentado de dos opciones con radios nativos (ocultos a la vista,
   * no al teclado). `onElegir` recibe si la elección vino de un clic o toque:
   * en ese caso se salta a la siguiente pregunta; con las flechas no, porque la
   * persona sólo se está moviendo entre opciones. La marca va en el propio
   * elemento (data-puntero) y no en un ref, que React no deja leer desde JSX
   * armado durante el render.
   */
  const segmentado = (k: string, opciones: [string, string][], onElegir: (valor: string, conPuntero: boolean) => void, ancho = "sm:w-48") => (
    <div className={`grid w-full grid-cols-2 gap-1 rounded-xl border bg-surface-muted p-1 ${ancho} ${borde(k)}`}>
      {opciones.map(([valor, texto]) => {
        const activo = v[k] === valor;
        return (
          <label
            key={valor}
            onPointerDown={(e) => (e.currentTarget.dataset.puntero = "si")}
            className={`flex min-h-11 cursor-pointer select-none items-center justify-center rounded-lg px-3 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--t-primario)] ${
              activo ? "bg-[var(--t-primario)] text-white shadow-sm" : "text-heading hover:bg-surface"
            }`}
          >
            <input
              type="radio"
              name={k}
              value={valor}
              checked={activo}
              onChange={(e) => {
                const etiqueta = e.currentTarget.parentElement;
                const conPuntero = etiqueta?.dataset.puntero === "si";
                if (etiqueta) delete etiqueta.dataset.puntero;
                onElegir(valor, conPuntero);
              }}
              aria-keyshortcuts={k in SI_NO ? (valor === "Sí" ? "S" : "N") : undefined}
              className="sr-only"
            />
            {texto}
          </label>
        );
      })}
    </div>
  );

  const siNo = (k: ClaveSiNo) => {
    const r = RESUMEN[k];
    const abierto = expandidos.has(k);
    const respondida = v[k] === "Sí" || v[k] === "No";
    const detalles = v[k] === "Sí" ? detallesDe(k) : [];
    const atajo = (e: KeyboardEvent<HTMLFieldSetElement>) => {
      const t = e.target as HTMLInputElement;
      if (t.tagName !== "INPUT" || t.type !== "radio" || e.altKey || e.ctrlKey || e.metaKey) return;
      const tecla = e.key.toLowerCase();
      if (tecla !== "s" && tecla !== "n") return;
      e.preventDefault();
      responder(k, tecla === "s" ? "Sí" : "No", true);
    };
    return (
      <fieldset
        key={k}
        data-campo={k}
        onKeyDown={atajo}
        aria-describedby={errVisible(k) ? `err-${k}` : undefined}
        className="scroll-mt-24 border-t border-hairline py-5 first:border-t-0 first:pt-0 last:pb-0"
      >
        {/* El texto oficial completo es el nombre accesible del grupo. */}
        <legend className="sr-only">{SI_NO[k]}</legend>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="flex min-w-0 flex-1 gap-3">
            <span
              aria-hidden
              className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                respondida && !errVisible(k) ? "border-transparent bg-[var(--t-suave)] text-[var(--t-primario)]" : "border-hairline"
              }`}
            >
              {respondida ? <Check className="size-3.5" strokeWidth={3} /> : null}
            </span>
            <div className="min-w-0">
              <p aria-hidden className="text-[0.95rem] leading-relaxed text-heading">
                {r ? r.corto : SI_NO[k]}
              </p>
              {r ? (
                <>
                  <button
                    type="button"
                    aria-expanded={abierto}
                    aria-controls={`completo-${k}`}
                    onClick={() =>
                      setExpandidos((prev) => {
                        const s = new Set(prev);
                        if (s.has(k)) s.delete(k);
                        else s.add(k);
                        return s;
                      })
                    }
                    className="-ml-1 mt-0.5 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium text-[var(--t-primario)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--t-primario)] sm:min-h-8"
                  >
                    {abierto ? "Ocultar" : r.boton}
                    <ChevronDown className={`size-4 transition-transform ${abierto ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  <p id={`completo-${k}`} hidden={!abierto} className="mt-1 rounded-lg bg-surface-muted p-3 text-sm leading-relaxed text-ink-soft">
                    {SI_NO[k]}
                  </p>
                </>
              ) : null}
            </div>
          </div>
          {segmentado(
            k,
            [
              ["Sí", "Sí"],
              ["No", "No"],
            ],
            (op, conPuntero) => {
              // Con flechas sólo se cambia la opción; el salto es para clic, toque o S/N.
              if (conPuntero) responder(k, op as "Sí" | "No", false);
              else poner(k, op);
            },
          )}
        </div>
        <div className="sm:pl-8">{err(k)}</div>
        {detalles.length ? (
          <div className="mt-4 grid gap-4 rounded-xl bg-surface-muted p-4 sm:ml-8 sm:grid-cols-2">
            {detalles.map((dk) => (
              <label key={dk} data-campo={dk} className="block scroll-mt-24">
                <span className="block text-sm text-heading">{DETALLE[dk].texto}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={120}
                  value={v[dk] ?? ""}
                  onChange={(e) => poner(dk, e.target.value)}
                  onBlur={(e) => e.target.value && marcar(dk)}
                  {...a11y(dk)}
                  className={`${campo} ${borde(dk)} mt-1.5 max-w-40`}
                />
                {err(dk)}
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>
    );
  };

  const etiqueta = "text-sm font-medium text-heading";

  const pasoPersonal = (
    <div className="grid gap-5 sm:grid-cols-2">
      <label data-campo="nombre" className="block scroll-mt-24">
        <span className={etiqueta}>Nombres</span>
        <input
          value={v.nombre ?? ""}
          onChange={(e) => poner("nombre", e.target.value)}
          onBlur={(e) => e.target.value && marcar("nombre")}
          {...a11y("nombre")}
          className={`${campo} ${borde("nombre")} mt-1.5`}
          autoComplete="off"
        />
        {err("nombre")}
      </label>
      <label data-campo="apellido" className="block scroll-mt-24">
        <span className={etiqueta}>Apellidos</span>
        <input
          value={v.apellido ?? ""}
          onChange={(e) => poner("apellido", e.target.value)}
          onBlur={(e) => e.target.value && marcar("apellido")}
          {...a11y("apellido")}
          className={`${campo} ${borde("apellido")} mt-1.5`}
          autoComplete="off"
        />
        {err("apellido")}
      </label>
      <label data-campo="tipo_doc" className="block scroll-mt-24">
        <span className={etiqueta}>Tipo de documento</span>
        <select value={v.tipo_doc ?? ""} onChange={(e) => poner("tipo_doc", e.target.value)} {...a11y("tipo_doc")} className={`${campo} ${borde("tipo_doc")} mt-1.5`}>
          <option value="">Seleccione…</option>
          {TIPOS_DOC.map((t) => (
            <option key={t.codigo} value={t.codigo}>
              {t.nombre}
            </option>
          ))}
        </select>
        {err("tipo_doc")}
      </label>
      <label data-campo="documento" className="block scroll-mt-24">
        <span className={etiqueta}>Documento de identidad</span>
        <input
          inputMode="numeric"
          value={v.documento ?? ""}
          onChange={(e) => {
            const limpio = e.target.value.replace(/\D/g, "");
            // Sólo se aceptan dígitos; si se pegó o tecleó otra cosa, se avisa en vez de descartarla en silencio.
            setDocFiltrado(limpio !== e.target.value);
            poner("documento", limpio);
          }}
          onBlur={(e) => e.target.value && marcar("documento")}
          {...a11y("documento", "ayuda-documento")}
          className={`${campo} ${borde("documento")} mt-1.5`}
          autoComplete="off"
        />
        <p id="ayuda-documento" aria-live="polite" className="mt-1.5 text-xs text-ink-soft">
          {docFiltrado ? "Sólo se admiten números: se quitaron los demás caracteres." : "Sólo números, sin puntos ni espacios."}
        </p>
        {err("documento")}
      </label>
      <label data-campo="fecha_nac" className="block scroll-mt-24">
        <span className={etiqueta}>Fecha de nacimiento</span>
        <input
          type="date"
          max={new Date().toISOString().slice(0, 10)}
          min="1900-01-01"
          value={v.fecha_nac ?? ""}
          onChange={(e) => poner("fecha_nac", e.target.value)}
          onBlur={(e) => e.target.value && marcar("fecha_nac")}
          {...a11y("fecha_nac", "edad-calculada")}
          className={`${campo} ${borde("fecha_nac")} mt-1.5`}
        />
        {/* La edad fuera del protocolo se anuncia al instante, sin ventana emergente. */}
        <div aria-live="polite">{err("fecha_nac")}</div>
      </label>
      <div className="block">
        <span className={etiqueta}>Edad actual (calculada)</span>
        <p
          id="edad-calculada"
          className={`mt-1.5 flex h-11 items-center rounded-lg border border-dashed px-3 text-sm tabular-nums ${
            errVisible("fecha_nac") && edad !== null ? "border-riesgo-alto bg-riesgo-alto-suave text-riesgo-alto" : "border-hairline bg-surface-muted text-heading"
          }`}
        >
          {edad !== null && edad >= 0 ? `${edad} años` : "Se calcula desde la fecha de nacimiento"}
        </p>
        <p className="mt-1.5 text-xs text-ink-soft">
          Rango del protocolo: {edadMin} a 80 años.
        </p>
      </div>
      <fieldset data-campo="sexo" className="scroll-mt-24 sm:col-span-2" aria-describedby={errVisible("sexo") ? "err-sexo" : undefined}>
        <legend className={etiqueta}>Sexo biológico</legend>
        <div className="mt-1.5">
          {segmentado(
            "sexo",
            [
              ["M", "Hombre"],
              ["F", "Mujer"],
            ],
            (val) => poner("sexo", val),
            "sm:w-64",
          )}
        </div>
        {err("sexo")}
      </fieldset>
      {geografia ? (
        <>
          <label data-campo="departamento" className="block scroll-mt-24">
            <span className={etiqueta}>Departamento de residencia</span>
            <select value={v.departamento ?? ""} onChange={(e) => poner("departamento", e.target.value)} {...a11y("departamento")} className={`${campo} ${borde("departamento")} mt-1.5`}>
              <option value="">Seleccione…</option>
              {DIVIPOLA.map((d) => (
                <option key={d.valor} value={d.valor}>
                  {d.nombre}
                </option>
              ))}
            </select>
            {err("departamento")}
          </label>
          <label data-campo="municipio" className="block scroll-mt-24">
            <span className={etiqueta}>Municipio de residencia</span>
            <select
              value={v.municipio ?? ""}
              onChange={(e) => poner("municipio", e.target.value)}
              disabled={!v.departamento}
              {...a11y("municipio")}
              className={`${campo} ${borde("municipio")} mt-1.5 disabled:opacity-50`}
            >
              <option value="">{v.departamento ? "Seleccione…" : "Elija primero el departamento"}</option>
              {municipios.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.nombre}
                </option>
              ))}
            </select>
            {err("municipio")}
          </label>
        </>
      ) : null}
    </div>
  );

  /* ------------------------------------------------------------------ */
  /* Revisión                                                            */
  /* ------------------------------------------------------------------ */

  const fechaLegible = (f?: string) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f.split("-").reverse().join("/") : "");
  const filasPersonales: [string, string][] = [
    ["Nombres", v.nombre ?? ""],
    ["Apellidos", v.apellido ?? ""],
    ["Documento", [TIPOS_DOC.find((t) => t.codigo === v.tipo_doc)?.nombre, v.documento].filter(Boolean).join(" · ")],
    ["Fecha de nacimiento", fechaLegible(v.fecha_nac) + (edad !== null && edad >= 0 ? ` (${edad} años)` : "")],
    ["Sexo biológico", { M: "Hombre", F: "Mujer" }[v.sexo] ?? ""],
    ...(geografia
      ? ([
          [
            "Residencia",
            [municipios.find((m) => m.valor === v.municipio)?.nombre, DIVIPOLA.find((d) => d.valor === v.departamento)?.nombre].filter(Boolean).join(", "),
          ],
        ] as [string, string][])
      : []),
  ];

  const pasoRevision = (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-ink-soft">
        Revise las respuestas antes de calcular. Con «Editar» vuelve a la sección; sus respuestas se conservan.
      </p>
      {[0, 1, 2, 3].map((i) => {
        const filas: { pregunta: string; respuesta: string; detalle?: [string, string][] }[] =
          i === 0
            ? filasPersonales.map(([pregunta, respuesta]) => ({ pregunta, respuesta }))
            : (BLOQUES[i - 1].preguntas as readonly ClaveSiNo[]).map((k) => ({
                pregunta: RESUMEN[k]?.corto ?? SI_NO[k],
                respuesta: v[k] ?? "",
                detalle: v[k] === "Sí" ? detallesDe(k).map((dk) => [DETALLE[dk].texto, v[dk] ?? ""] as [string, string]) : undefined,
              }));
        const completo = pasoValido(i);
        return (
          <section key={i} className="rounded-xl border border-hairline" aria-labelledby={`rev-${i}`}>
            <header className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-2.5 sm:px-5">
              <h3 id={`rev-${i}`} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-heading">
                {completo ? (
                  <CheckCircle2 className="size-4 shrink-0 text-[var(--t-primario)]" aria-hidden />
                ) : (
                  <AlertTriangle className="size-4 shrink-0 text-riesgo-alto" aria-hidden />
                )}
                <span className="truncate">{PASOS[i].titulo}</span>
                {!completo ? <span className="sr-only">(incompleto)</span> : null}
              </h3>
              <button
                type="button"
                onClick={() => irA(i)}
                aria-label={`Editar ${PASOS[i].titulo.toLowerCase()}`}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[var(--t-primario)] hover:bg-[var(--t-suave)] focus-visible:outline-2 focus-visible:outline-[var(--t-primario)] sm:min-h-9"
              >
                <Pencil className="size-3.5" aria-hidden />
                Editar
              </button>
            </header>
            <dl className="divide-y divide-hairline">
              {filas.map((f) => (
                // dt y dd deben ser hijos directos del div de la lista, así que
                // cada detalle es su propia fila, sangrada bajo su pregunta.
                <Fragment key={f.pregunta}>
                  <div className="grid gap-1 px-4 py-2.5 sm:grid-cols-[1fr_auto] sm:gap-6 sm:px-5">
                    <dt className="text-sm text-ink-soft">{f.pregunta}</dt>
                    <dd className="text-sm font-semibold text-heading sm:text-right">
                      {f.respuesta || <span className="font-medium text-riesgo-alto">Sin responder</span>}
                    </dd>
                  </div>
                  {f.detalle?.map(([t, val]) => (
                    <div
                      key={t}
                      className="mx-4 mb-2.5 grid gap-0.5 border-t-0! border-l-2 border-[var(--t-suave)] pl-3 sm:mx-5 sm:grid-cols-[1fr_auto] sm:gap-6"
                    >
                      <dt className="text-xs leading-relaxed text-ink-soft">{t}</dt>
                      <dd className="text-sm font-semibold tabular-nums text-heading sm:text-right">
                        {val || <span className="font-medium text-riesgo-alto">Sin responder</span>}
                      </dd>
                    </div>
                  ))}
                </Fragment>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );

  /* ------------------------------------------------------------------ */
  /* Resultado                                                           */
  /* ------------------------------------------------------------------ */

  if (resultado) {
    const c = COLOR[resultado.claseRiesgo];
    const nivel = NIVELES.indexOf(resultado.claseRiesgo);
    return (
      <div ref={raiz} className="scroll-mt-20">
        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-7 print:border-0 print:p-0" aria-labelledby="titulo-resultado">
          <p className="text-sm text-ink-soft">Resultado de la calculadora de riesgo</p>
          <h2 id="titulo-resultado" ref={titulo} tabIndex={-1} className="mt-1 text-xl font-bold text-heading outline-none">
            {v.nombre} {v.apellido}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{filasPersonales.slice(2).map(([, r]) => r).filter(Boolean).join(" · ")}</p>

          <div className={`mt-6 rounded-2xl p-5 sm:p-6 ${c.suave}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Puntaje calculado</p>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p className={`text-2xl font-bold ${c.texto}`}>{resultado.claseRiesgo}</p>
              <p className="text-3xl font-bold tabular-nums text-heading sm:text-4xl">{(resultado.prob * 100).toFixed(2).replace(".", ",")} %</p>
            </div>
            <p className="mt-1 text-sm text-heading">de desarrollar cáncer de pulmón en los próximos 6 años</p>

            {/* Medidor por nivel: los cortes dependen de si fuma, así que se marca la clase, no una escala continua. */}
            <div className="mt-5" role="img" aria-label={`Nivel de riesgo: ${resultado.claseRiesgo.replace("Riesgo ", "")}, de bajo, moderado y alto`}>
              <div className="grid grid-cols-3 gap-1.5">
                {NIVELES.map((n, i) => (
                  <span key={n} className={`h-3 rounded-full ${i === nivel ? COLOR[n].fuerte : "bg-black/10"} ${i === nivel ? "ring-2 ring-white" : ""}`} />
                ))}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-xs">
                {NIVELES.map((n, i) => (
                  <span key={n} className={`text-center ${i === nivel ? `font-bold ${COLOR[n].texto}` : "text-ink-soft"}`}>
                    {n.replace("Riesgo ", "").replace(/^./, (l) => l.toUpperCase())}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <h3 className="mt-6 text-sm font-semibold text-heading">Recomendación</h3>
          <p className="mt-1.5 leading-relaxed text-heading">{resultado.recomendacion}</p>

          {guardado ? (
            <p role="status" className="mt-5 flex items-start gap-2 rounded-lg bg-riesgo-bajo-suave p-3 text-sm text-heading">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-riesgo-bajo" aria-hidden />
              <span>
                El registro fue guardado ({guardado.fecha}, hora de Colombia).{" "}
                <Link href={`/portal/${slug}/registros`} className="font-semibold text-[var(--t-primario)] underline print:no-underline">
                  Verlo en Registros
                </Link>
              </span>
            </p>
          ) : null}
          {errorGuardar ? (
            <p role="alert" className="mt-5 rounded-lg bg-riesgo-alto-suave p-3 text-sm text-heading">
              {errorGuardar}
            </p>
          ) : null}
          {!escritura ? (
            <p className="mt-5 rounded-lg bg-surface-muted p-3 text-xs leading-relaxed text-ink-soft print:hidden">
              El portal está en modo de consulta para {empresa}: el cálculo es válido, pero el registro todavía se guarda desde la aplicación actual.
            </p>
          ) : null}

          <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center print:hidden">
            {!guardado ? (
              <button type="button" onClick={corregir} className={`${secundario} sm:mr-auto`}>
                <ArrowLeft className="size-4" aria-hidden />
                Corregir respuestas
              </button>
            ) : (
              <span className="hidden sm:mr-auto sm:block" />
            )}
            <button type="button" onClick={() => window.print()} className={secundario}>
              <Printer className="size-4" aria-hidden />
              Imprimir
            </button>
            <button type="button" onClick={nuevo} className={secundario}>
              <RotateCcw className="size-4" aria-hidden />
              Nueva encuesta
            </button>
            {guardado ? (
              <Link href={`/portal/${slug}/registros`} className={primario}>
                <Table2 className="size-4" aria-hidden />
                Ver registros
              </Link>
            ) : (
              <button
                type="button"
                onClick={guardarRegistro}
                disabled={!escritura || guardando}
                title={escritura ? undefined : "Disponible cuando se habilite la escritura en esta base"}
                className={`${primario} disabled:cursor-not-allowed disabled:opacity-45`}
              >
                {guardando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
                Guardar registro
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Encuesta por pasos                                                  */
  /* ------------------------------------------------------------------ */

  const porcentaje = requeridos.length ? Math.round((respondidas / requeridos.length) * 100) : 0;

  return (
    <div ref={raiz} className="scroll-mt-20">
      {/* Indicador de pasos y progreso */}
      <nav aria-label="Pasos de la encuesta" className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-3 sm:hidden">
          <p className="text-sm font-semibold text-heading">
            Paso {paso + 1} de {PASOS.length} · {PASOS[paso].corto}
          </p>
        </div>
        <ol className="mt-3 grid grid-cols-5 gap-1 sm:mt-0 sm:gap-2">
          {PASOS.map((p, i) => {
            const hecho = i < REVISION && pasoValido(i) && i !== paso;
            const actual = i === paso;
            const puede = alcanzable(i);
            return (
              <li key={p.corto} className="min-w-0">
                <button
                  type="button"
                  onClick={() => irAPasoIndicado(i)}
                  disabled={!puede}
                  aria-current={actual ? "step" : undefined}
                  aria-label={`Paso ${i + 1}: ${p.titulo}${hecho ? " (completo)" : ""}`}
                  className="group flex w-full min-w-0 flex-col gap-2 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--t-primario)] disabled:cursor-not-allowed"
                >
                  <span
                    aria-hidden
                    className={`h-1.5 w-full rounded-full transition-colors ${actual || hecho ? "bg-[var(--t-primario)]" : "bg-surface-sunken"} ${hecho && !actual ? "opacity-60" : ""}`}
                  />
                  <span aria-hidden className="hidden min-w-0 items-center gap-2 sm:flex">
                    <span
                      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                        actual
                          ? "bg-[var(--t-primario)] text-white"
                          : hecho
                            ? "bg-[var(--t-suave)] text-[var(--t-primario)]"
                            : "border border-hairline text-ink-soft"
                      }`}
                    >
                      {hecho ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                    </span>
                    <span
                      className={`truncate text-xs font-medium ${actual ? "text-heading" : puede ? "text-ink-soft group-hover:text-heading" : "text-ink-soft/60"}`}
                    >
                      {p.corto}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Preguntas respondidas"
            aria-valuemin={0}
            aria-valuemax={requeridos.length}
            aria-valuenow={respondidas}
            aria-valuetext={`${respondidas} de ${requeridos.length} respondidas`}
            className="h-1 flex-1 overflow-hidden rounded-full bg-surface-sunken"
          >
            <div className="h-full rounded-full bg-[var(--t-acento)] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${porcentaje}%` }} />
          </div>
          <p className="shrink-0 text-xs tabular-nums text-ink-soft">
            {respondidas} de {requeridos.length} respondidas
          </p>
        </div>
      </nav>

      {/* Paso actual */}
      <section className="mt-4 rounded-2xl border border-hairline bg-surface p-5 sm:p-7" aria-labelledby="titulo-paso">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--t-primario)]">
          Paso {paso + 1} de {PASOS.length}
        </p>
        <h2 id="titulo-paso" ref={titulo} tabIndex={-1} className="mt-1 text-lg font-bold text-heading outline-none">
          {PASOS[paso].titulo}
        </h2>
        {paso >= 1 && paso <= 3 ? (
          <p className="mt-1 hidden text-xs text-ink-soft sm:block">
            Con el teclado: en una pregunta, pulse <kbd className="rounded border border-hairline px-1 font-sans">S</kbd> para Sí o{" "}
            <kbd className="rounded border border-hairline px-1 font-sans">N</kbd> para No.
          </p>
        ) : null}
        <div className="mt-6">
          {paso === 0 ? pasoPersonal : paso === REVISION ? pasoRevision : (BLOQUES[paso - 1].preguntas as readonly ClaveSiNo[]).map((k) => siNo(k))}
        </div>
      </section>

      {/*
        Navegación. En móvil, barra pegada abajo a todo lo ancho (respeta la zona
        segura del iPhone) para no tener que bajar hasta el final del paso; desde
        `md` queda al pie, en el flujo normal.
      */}
      <div className="sticky bottom-0 z-20 -mx-5 mt-4 border-t border-hairline bg-surface/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none print:hidden">
        <div className="flex items-center gap-2 sm:gap-3">
          {paso > 0 ? (
            <button type="button" onClick={() => irA(paso - 1)} className={`${secundario} flex-1 sm:flex-none`}>
              <ArrowLeft className="size-4" aria-hidden />
              Anterior
            </button>
          ) : null}
          {paso < REVISION ? (
            <button id="encuesta-siguiente" type="button" onClick={siguientePaso} className={`${primario} flex-[2] sm:ml-auto sm:flex-none`}>
              Siguiente
              <ArrowRight className="size-4" aria-hidden />
            </button>
          ) : (
            <button type="button" onClick={calcular} className={`${primario} flex-[2] sm:ml-auto sm:flex-none`}>
              <Calculator className="size-4" aria-hidden />
              Calcular riesgo
            </button>
          )}
        </div>
      </div>

      {/* Aviso de diagnóstico previo de cáncer de pulmón (corta el flujo, como en Shiny). */}
      {aviso ? (
        <Modal titulo="Información" onCerrar={() => setAviso(null)}>
          <p className="leading-relaxed text-heading">{aviso}</p>
          <div className="mt-6 flex justify-end">
            <button type="button" autoFocus onClick={() => setAviso(null)} className="h-11 rounded-lg bg-[var(--t-primario)] px-5 text-sm font-semibold text-white">
              Entendido
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

const primario =
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--t-primario)] px-6 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--t-primario)]";
const secundario =
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-hairline bg-surface px-5 text-sm font-medium text-heading transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--t-primario)]";

function Modal({ titulo, children, onCerrar }: { titulo: string; children: ReactNode; onCerrar?: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onKeyDown={(e) => e.key === "Escape" && onCerrar?.()}
    >
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 cursor-default bg-black/45" disabled={!onCerrar} tabIndex={-1} />
      <div className="relative w-full max-w-lg rounded-2xl bg-surface p-6 shadow-2xl sm:p-7">
        <h2 className="text-lg font-bold text-heading">{titulo}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
