"use client";

import { AlertCircle, CheckCircle2, Inbox, Mail } from "lucide-react";
import { startTransition, useActionState, useState } from "react";

/**
 * Usuarios de la aplicación anterior (Shiny) que aún no pasaron al ingreso
 * por correo, con "Invitar por correo" en cada uno. Lo usan el panel /admin
 * (todas las empresas) y el portal de cada empresa (sólo la suya); la acción
 * que llega por props es la que comprueba quién puede invitar a quién.
 *
 * Sólo se muestran usuario, nombre y rol: nada de claves.
 */

export type Pendiente = { usuario: string; nombre: string | null; rol: string };

export type EstadoInvitarPendiente = {
  ok: boolean;
  error: string | null;
  errores?: Record<string, string>;
  correo?: { para: string; local: boolean };
  mensaje?: string;
};

type Accion = (prev: EstadoInvitarPendiente, datos: FormData) => Promise<EstadoInvitarPendiente>;

const ESTILOS = {
  portal: {
    campo:
      "h-10 w-full min-w-0 rounded-lg border border-hairline bg-surface px-3 text-sm text-heading outline-none focus:border-[var(--t-primario)]",
    boton:
      "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--t-primario)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50",
    pastilla: "rounded-full bg-[var(--t-suave)] px-2.5 py-0.5 text-xs font-medium text-[var(--t-profundo)]",
  },
  admin: {
    campo: "mac-campo border-[#d2d2d7]",
    boton: "mac-btn mac-btn-primario shrink-0 gap-1.5",
    pastilla: "rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-medium text-ink-soft",
  },
} as const;

function Fila({
  p,
  accion,
  ocultos,
  estilo,
  etiquetaRol,
}: {
  p: Pendiente;
  accion: Accion;
  ocultos: Record<string, string>;
  estilo: keyof typeof ESTILOS;
  etiquetaRol: Record<string, string>;
}) {
  const [estado, enviar, enviando] = useActionState(accion, { ok: false, error: null });
  const e = ESTILOS[estilo];
  const id = `pend-${p.usuario.replace(/[^A-Za-z0-9_-]/g, "_")}`;

  return (
    <li className="px-5 py-4 sm:px-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium text-heading">
            <span className="break-all">{p.usuario}</span>
            <span className={e.pastilla}>{etiquetaRol[p.rol] ?? p.rol}</span>
          </p>
          {p.nombre ? <p className="mt-0.5 text-sm break-words text-ink-soft">{p.nombre}</p> : null}
        </div>
        {estado.ok ? null : (
          <form
            noValidate
            onSubmit={(ev) => {
              ev.preventDefault();
              const datos = new FormData(ev.currentTarget);
              startTransition(() => enviar(datos));
            }}
            className="flex w-full flex-col gap-2 sm:flex-row md:w-auto"
          >
            {Object.entries(ocultos).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <input type="hidden" name="usuario_shiny" value={p.usuario} />
            <label htmlFor={id} className="sr-only">
              Correo de {p.nombre ?? p.usuario}
            </label>
            <input
              id={id}
              name="correo"
              type="email"
              required
              autoComplete="off"
              placeholder="correo@institucion.com"
              aria-invalid={estado.errores?.correo ? true : undefined}
              aria-describedby={estado.error ? `${id}-error` : undefined}
              className={`${e.campo} sm:w-64`}
            />
            <button type="submit" disabled={enviando} className={e.boton}>
              <Mail className="size-4" strokeWidth={2} />
              {enviando ? "Invitando…" : "Invitar por correo"}
            </button>
          </form>
        )}
      </div>
      {estado.error ? (
        <p id={`${id}-error`} role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-700" strokeWidth={2.25} />
          <span>{estado.error}</span>
        </p>
      ) : null}
      {estado.ok && estado.mensaje ? (
        <div className="mt-3 space-y-2">
          <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
            <span>{estado.mensaje}</span>
          </p>
          {estado.correo?.local ? (
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <Inbox className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
              <span>
                Modo local: el correo no se envió,{" "}
                <a href="/acceso/buzon-local" target="_blank" rel="noopener" className="font-medium underline">
                  ábralo en el buzón local
                </a>
                .
              </span>
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function PendientesShiny({
  pendientes,
  accion,
  ocultos = {},
  estilo,
  etiquetaRol,
}: {
  pendientes: Pendiente[];
  accion: Accion;
  ocultos?: Record<string, string>;
  estilo: keyof typeof ESTILOS;
  etiquetaRol: Record<string, string>;
}) {
  /*
   * Se fija la lista de la primera carga: al invitar, la acción revalida la
   * página y la persona sale de `pendientes`; si la fila desapareciera en ese
   * momento se perdería el aviso de "Invitación enviada". Al recargar ya no está.
   */
  const [lista] = useState(pendientes);
  if (!lista.length) {
    return <p className="px-5 py-6 text-sm text-ink-soft sm:px-6">No quedan usuarios de la aplicación anterior por migrar.</p>;
  }
  return (
    <ul className="divide-y divide-hairline">
      {lista.map((p) => (
        <Fila key={p.usuario} p={p} accion={accion} ocultos={ocultos} estilo={estilo} etiquetaRol={etiquetaRol} />
      ))}
    </ul>
  );
}
