"use client";

import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { EstadoPerfil } from "../../lib/perfil";
import { cambiarMiClave } from "../../lib/perfil-acciones";

/**
 * Formulario de cambio de la contraseña propia en "Mi perfil".
 *
 * Se envía con onSubmit + startTransition y no con `action={}`: React vacía el
 * formulario al terminar una acción y, si la actual no coincide, la persona
 * tendría que volver a escribir las tres. Al terminar bien sí se vacía a mano,
 * para que la clave nueva no quede en pantalla.
 */

const INICIAL: EstadoPerfil = { ok: false, error: null };

const campo =
  "h-11 w-full min-w-0 rounded-lg border bg-surface pr-12 pl-3 text-sm text-heading outline-none transition-colors focus:border-[var(--t-primario)]";
const borde = (e?: string) => (e ? "border-riesgo-alto" : "border-hairline");

function CampoClave({
  nombre,
  etiqueta,
  autoComplete,
  error,
  ayuda,
  visible,
}: {
  nombre: string;
  etiqueta: string;
  autoComplete: "current-password" | "new-password";
  error?: string;
  ayuda?: string;
  visible: boolean;
}) {
  const id = `clave-${nombre}`;
  const idAyuda = `${id}-ayuda`;
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-ink-soft">
        {etiqueta}
      </label>
      <input
        id={id}
        name={nombre}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required
        spellCheck={false}
        autoCapitalize="none"
        aria-invalid={error ? true : undefined}
        aria-describedby={error || ayuda ? idAyuda : undefined}
        className={`${campo} ${borde(error)} mt-1.5`}
      />
      {error ? (
        <span id={idAyuda} className="mt-1 block text-xs text-riesgo-alto">
          {error}
        </span>
      ) : ayuda ? (
        <span id={idAyuda} className="mt-1 block text-xs text-ink-soft">
          {ayuda}
        </span>
      ) : null}
    </div>
  );
}

export function CambiarClave({ slug, minimo, correo }: { slug: string; minimo: number; correo: string }) {
  const [estado, enviar, enviando] = useActionState(cambiarMiClave, INICIAL);
  // Un solo botón para las tres: es lo habitual y evita tres ojos en fila.
  const [visible, setVisible] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);
  const e = estado.errores ?? {};

  // Tras un cambio correcto se vuelven a ocultar (ajuste durante el render,
  // como recomienda React frente a un efecto) y se vacían los campos a mano,
  // porque el envío por onSubmit no lo hace: la clave nueva no debe quedar a la vista.
  const [estadoPrevio, setEstadoPrevio] = useState(estado);
  if (estadoPrevio !== estado) {
    setEstadoPrevio(estado);
    if (estado.ok) setVisible(false);
  }
  useEffect(() => {
    if (estado.ok) formulario.current?.reset();
  }, [estado]);

  return (
    <form
      ref={formulario}
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        const datos = new FormData(ev.currentTarget);
        startTransition(() => enviar(datos));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="empresa" value={slug} />
      {/* Usuario oculto para que el gestor de contraseñas sepa a qué cuenta va la clave nueva. */}
      <input type="text" name="usuario" value={correo} autoComplete="username" readOnly hidden />

      <CampoClave nombre="actual" etiqueta="Contraseña actual" autoComplete="current-password" error={e.actual} visible={visible} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoClave
          nombre="nueva"
          etiqueta="Contraseña nueva"
          autoComplete="new-password"
          error={e.nueva}
          ayuda={`Mínimo ${minimo} caracteres.`}
          visible={visible}
        />
        <CampoClave nombre="confirmar" etiqueta="Confirmar la nueva" autoComplete="new-password" error={e.confirmar} visible={visible} />
      </div>

      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-pressed={visible}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-soft hover:text-heading"
      >
        {visible ? <EyeOff className="size-4" strokeWidth={2} /> : <Eye className="size-4" strokeWidth={2} />}
        {visible ? "Ocultar contraseñas" : "Mostrar contraseñas"}
      </button>

      {estado.error ? (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-700" strokeWidth={2.25} />
          <span>{estado.error}</span>
        </p>
      ) : null}
      {estado.ok && estado.mensaje ? (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-[var(--t-suave)] px-4 py-3 text-sm text-[var(--t-profundo)]">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
          <span>{estado.mensaje}</span>
        </p>
      ) : null}

      <button
        type="submit"
        disabled={enviando}
        className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--t-primario)] px-5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 sm:w-auto"
      >
        {enviando ? "Guardando…" : "Cambiar contraseña"}
      </button>
    </form>
  );
}
