"use client";

import { startTransition, useActionState, useState } from "react";
import { guardarEmpresa, type Estado } from "../../lib/admin-acciones";
import type { EmpresaFila } from "../../lib/portal-central";
import { MensajeError, MensajeOk } from "./Avisos";
import { borde, botonPrimario, campo, etiqueta, tarjeta } from "./estilos";

const INICIAL: Estado = { ok: false, error: null };

/** Valores de una empresa nueva: los de la segunda generación de Shiny. */
const NUEVA = {
  nombre: "",
  slug: "",
  esquema: "",
  columna_usuario: "usuario",
  usuarios_con_ficha: true,
  geografia: true,
  edad_min: 50,
  escritura: false,
  prueba: false,
  color_primario: "#0B62A0",
  color_profundo: "#002855",
  color_acento: "#00AEC7",
  color_suave: "#EAF3FA",
};

function aSlug(nombre: string) {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

const COLORES = [
  { k: "color_primario", t: "Primario", ayuda: "Color de marca; lleva texto blanco encima" },
  { k: "color_profundo", t: "Profundo", ayuda: "Fondo de la barra lateral" },
  { k: "color_acento", t: "Acento", ayuda: "Solo detalles" },
  { k: "color_suave", t: "Suave", ayuda: "Fondos claros" },
] as const;

export function FormEmpresa({ empresa }: { empresa?: EmpresaFila }) {
  const [estado, enviar, enviando] = useActionState(guardarEmpresa, INICIAL);
  const v = empresa ?? NUEVA;
  const [slug, setSlug] = useState(v.slug);
  const [slugTocado, setSlugTocado] = useState(Boolean(empresa));
  const [colores, setColores] = useState({
    color_primario: v.color_primario,
    color_profundo: v.color_profundo,
    color_acento: v.color_acento,
    color_suave: v.color_suave,
  });
  const e = estado.errores ?? {};
  const err = (k: string) => (e[k] ? <span className="mt-1 block text-xs text-riesgo-alto">{e[k]}</span> : null);

  return (
    <form
      className="space-y-5"
      onSubmit={(ev) => {
        // Sin `action={enviar}` a propósito: React vacía el formulario al
        // terminar y se perdería lo escrito si la validación falla.
        ev.preventDefault();
        const datos = new FormData(ev.currentTarget);
        startTransition(() => enviar(datos));
      }}
    >
      {empresa ? <input type="hidden" name="id" value={empresa.id} /> : null}

      <section className={`${tarjeta} p-5 sm:p-6`}>
        <h2 className="text-[15px] font-semibold text-heading">Datos generales</h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className={etiqueta}>Nombre</span>
            <input
              name="nombre"
              defaultValue={v.nombre}
              required
              onChange={(ev) => {
                if (!slugTocado) setSlug(aSlug(ev.target.value));
              }}
              className={`${campo} ${borde(e.nombre)} mt-1.5`}
            />
            {err("nombre")}
          </label>
          <label className="block">
            <span className={etiqueta}>Ruta del portal</span>
            <div className="mt-1.5 flex items-center">
              <span className="inline-flex h-[2.125rem] items-center rounded-l-[0.4375rem] border border-r-0 border-[#d2d2d7] bg-[#f5f5f7] px-2.5 font-mono text-xs text-ink-soft">
                /portal/
              </span>
              <input
                name="slug"
                value={slug}
                required
                onChange={(ev) => {
                  setSlugTocado(true);
                  setSlug(ev.target.value.toLowerCase());
                }}
                className={`${campo} ${borde(e.slug)} rounded-l-none font-mono`}
              />
            </div>
            {err("slug")}
          </label>
          <label className="block">
            <span className={etiqueta}>Esquema MySQL de sus datos</span>
            <input
              name="esquema"
              defaultValue={v.esquema}
              required
              placeholder="capulmon_nueva_DB"
              className={`${campo} ${borde(e.esquema)} mt-1.5 font-mono`}
            />
            {err("esquema")}
          </label>
          <label className="block">
            <span className={etiqueta}>Edad mínima de la encuesta</span>
            <input
              name="edad_min"
              type="number"
              min={18}
              max={80}
              defaultValue={v.edad_min}
              required
              className={`${campo} ${borde(e.edad_min)} mt-1.5`}
            />
            {err("edad_min")}
          </label>
        </div>
      </section>

      <section className={`${tarjeta} p-5 sm:p-6`}>
        <h2 className="text-[15px] font-semibold text-heading">Colores de marca</h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {COLORES.map(({ k, t, ayuda }) => (
            <label key={k} className="block">
              <span className={etiqueta}>{t}</span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`${t}, selector`}
                  value={colores[k]}
                  onChange={(ev) => setColores((c) => ({ ...c, [k]: ev.target.value.toUpperCase() }))}
                  className="h-[2.125rem] w-10 shrink-0 cursor-pointer rounded-[0.4375rem] border border-[#d2d2d7] bg-surface p-0.5"
                />
                <input
                  name={k}
                  value={colores[k]}
                  onChange={(ev) => setColores((c) => ({ ...c, [k]: ev.target.value }))}
                  className={`${campo} ${borde(e[k])} font-mono uppercase`}
                />
              </div>
              <span className="mt-1 block text-xs text-ink-soft">{ayuda}</span>
              {err(k)}
            </label>
          ))}
        </div>
        <div
          className="mt-5 flex items-center gap-3 rounded-[0.625rem] p-3 text-[13px]"
          style={{ background: colores.color_profundo, color: "#fff" }}
        >
          <span className="rounded-lg px-3 py-1.5 font-medium" style={{ background: colores.color_primario }}>
            Vista previa
          </span>
          <span className="size-3 rounded-full" style={{ background: colores.color_acento }} />
          <span className="ml-auto rounded-lg px-3 py-1.5" style={{ background: colores.color_suave, color: colores.color_profundo }}>
            Fondo suave
          </span>
        </div>
      </section>

      <details className={`${tarjeta} p-5 sm:p-6`} open={!empresa}>
        <summary className="cursor-pointer text-[15px] font-semibold text-heading">Opciones técnicas</summary>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className={etiqueta}>Columna de usuario en su tabla users</span>
            <select name="columna_usuario" defaultValue={v.columna_usuario} className={`${campo} border-[#d2d2d7] mt-1.5`}>
              <option value="usuario">usuario (segunda generación)</option>
              <option value="username">username (primera generación)</option>
            </select>
          </label>
          <div className="divide-y divide-[var(--mac-separador)] overflow-hidden rounded-[0.625rem] border border-[var(--mac-separador)] sm:col-span-2">
            {(
              [
                ["usuarios_con_ficha", "Sus usuarios tienen nombre, institución y área"],
                ["geografia", "Guarda departamento y municipio"],
                ["escritura", "El portal puede guardar encuestas en su base"],
                ["prueba", "Es una empresa de prueba (no cuenta en listados)"],
              ] as const
            ).map(([k, t]) => (
              <label key={k} className="flex cursor-pointer items-center justify-between gap-4 px-4 py-2.5 text-[13px] text-heading">
                {t}
                <input type="checkbox" role="switch" name={k} defaultChecked={v[k]} className="mac-switch" />
              </label>
            ))}
          </div>
        </div>
      </details>

      <div className="space-y-4">
        <MensajeError texto={estado.error} />
        {estado.ok && !enviando ? <MensajeOk texto="Cambios guardados." /> : null}
        <button type="submit" disabled={enviando} className={botonPrimario}>
          {enviando ? "Guardando…" : empresa ? "Guardar cambios" : "Crear empresa"}
        </button>
      </div>
    </form>
  );
}
