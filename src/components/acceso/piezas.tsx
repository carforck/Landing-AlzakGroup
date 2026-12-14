"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Inbox } from "lucide-react";
import { brand, site } from "../../content/site";

/**
 * Piezas de las pantallas de /acceso, con el mismo estilo del formulario de
 * ingreso (LoginForm): logotipo arriba, título grande, campos de 48 px y el
 * botón azul petróleo. Así el puente, la recuperación y la invitación se
 * reconocen como parte del mismo sitio.
 */

export function Encabezado({ eyebrow, titulo, children }: { eyebrow: string; titulo: string; children?: ReactNode }) {
  return (
    <>
      {/* El logotipo confirma al visitante que está en el sitio correcto y no en una copia. */}
      <Image
        src={brand.logo.color}
        alt={site.name}
        width={brand.logo.aspect.width}
        height={brand.logo.aspect.height}
        priority
        className="h-9 w-auto dark:hidden"
      />
      <Image
        src={brand.logo.white}
        alt={site.name}
        width={brand.logo.aspect.width}
        height={brand.logo.aspect.height}
        priority
        className="hidden h-9 w-auto dark:block"
      />
      <p className="eyebrow mt-10">{eyebrow}</p>
      <h1 className="display mt-4 text-[1.75rem] text-heading sm:text-[2.125rem]">{titulo}</h1>
      {children ? <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink-soft dark:text-body">{children}</div> : null}
    </>
  );
}

export const claseCampo =
  "h-12 w-full min-w-0 rounded-xl border bg-surface px-4 text-sm text-heading transition-colors duration-200 outline-none placeholder:text-ink-soft focus:border-menta-500 focus:ring-3 focus:ring-menta-400/20";
const borde = (error?: string) => (error ? "border-red-500 dark:border-red-400" : "border-hairline");

type PropsCampo = {
  nombre: string;
  etiqueta: string;
  tipo?: "text" | "email" | "password";
  autoComplete: string;
  error?: string;
  ayuda?: string;
  defecto?: string;
  placeholder?: string;
  inputMode?: "numeric" | "email" | "text";
  maxLength?: number;
  pattern?: string;
  autoFocus?: boolean;
};

/** Campo con etiqueta visible, error asociado por aria-describedby y aria-invalid. */
export function Campo({ nombre, etiqueta, tipo = "text", autoComplete, error, ayuda, defecto, placeholder, inputMode, maxLength, pattern, autoFocus }: PropsCampo) {
  const id = `campo-${nombre}`;
  const idNota = `${id}-nota`;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-heading">
        {etiqueta}
      </label>
      <input
        id={id}
        name={nombre}
        type={tipo}
        autoComplete={autoComplete}
        required
        defaultValue={defecto}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={maxLength}
        pattern={pattern}
        autoFocus={autoFocus}
        spellCheck={false}
        autoCapitalize="none"
        aria-invalid={error ? true : undefined}
        aria-describedby={error || ayuda ? idNota : undefined}
        className={`${claseCampo} ${borde(error)} mt-2`}
      />
      <Nota id={idNota} error={error} ayuda={ayuda} />
    </div>
  );
}

function Nota({ id, error, ayuda }: { id: string; error?: string; ayuda?: string }) {
  if (error) {
    return (
      <span id={id} className="mt-1.5 block text-xs text-red-700 dark:text-red-300">
        {error}
      </span>
    );
  }
  return ayuda ? (
    <span id={id} className="mt-1.5 block text-xs text-ink-soft">
      {ayuda}
    </span>
  ) : null;
}

/** Contraseña nueva y su confirmación, con un solo botón para mostrarlas. */
export function ClavesNuevas({ errores, minimo }: { errores: Record<string, string>; minimo: number }) {
  const [ver, setVer] = useState(false);
  const tipo = ver ? "text" : "password";
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="campo-nueva" className="text-sm font-medium text-heading">
          Contraseña nueva
        </label>
        <input
          id="campo-nueva"
          name="nueva"
          type={tipo}
          autoComplete="new-password"
          required
          minLength={minimo}
          aria-invalid={errores.nueva ? true : undefined}
          aria-describedby="campo-nueva-nota"
          className={`${claseCampo} ${borde(errores.nueva)} mt-2`}
        />
        <Nota id="campo-nueva-nota" error={errores.nueva} ayuda={`Mínimo ${minimo} caracteres. Una frase corta es fácil de recordar y difícil de adivinar.`} />
      </div>
      <div>
        <label htmlFor="campo-confirmar" className="text-sm font-medium text-heading">
          Confirmar la contraseña
        </label>
        <input
          id="campo-confirmar"
          name="confirmar"
          type={tipo}
          autoComplete="new-password"
          required
          aria-invalid={errores.confirmar ? true : undefined}
          aria-describedby={errores.confirmar ? "campo-confirmar-nota" : undefined}
          className={`${claseCampo} ${borde(errores.confirmar)} mt-2`}
        />
        <Nota id="campo-confirmar-nota" error={errores.confirmar} />
      </div>
      <button
        type="button"
        onClick={() => setVer((v) => !v)}
        aria-pressed={ver}
        className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-soft hover:text-heading"
      >
        {ver ? <EyeOff className="size-4" strokeWidth={2} /> : <Eye className="size-4" strokeWidth={2} />}
        {ver ? "Ocultar contraseñas" : "Mostrar contraseñas"}
      </button>
    </div>
  );
}

/**
 * Casilla de autorización de tratamiento de datos (Ley 1581 de 2012).
 * Obligatoria y sin marcar por defecto: la autorización debe ser expresa.
 */
export function AutorizaDatos({ error }: { error?: string }) {
  return (
    <div>
      <label className="flex items-start gap-3 text-sm leading-relaxed text-heading">
        <input
          type="checkbox"
          name="autoriza"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "autoriza-nota" : undefined}
          className="mt-1 size-4 shrink-0 accent-menta-700"
        />
        <span>
          Autorizo a ALZAK a tratar mis datos de contacto (nombre y correo) para darme acceso al portal y escribirme sobre
          mi cuenta, conforme a la Ley 1581 de 2012 y a la{" "}
          <Link href="/privacidad" target="_blank" className="font-medium text-menta-700 underline dark:text-menta-300">
            política de privacidad
          </Link>
          .
        </span>
      </label>
      {error ? (
        <span id="autoriza-nota" className="mt-1.5 block text-xs text-red-700 dark:text-red-300">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function Alerta({ texto }: { texto: string | null | undefined }) {
  if (!texto) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/30"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-700 dark:text-red-300" strokeWidth={2.25} />
      <p className="text-sm text-red-900 dark:text-red-200">{texto}</p>
    </div>
  );
}

export function Hecho({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl border border-menta-200 bg-menta-50 p-4 dark:border-menta-900 dark:bg-menta-900/30">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-menta-700 dark:text-menta-300" strokeWidth={2.25} />
      <div className="text-sm text-menta-900 dark:text-menta-100">{children}</div>
    </div>
  );
}

/**
 * Aviso de desarrollo: el correo no salió, quedó en el buzón local. Sólo se
 * pinta cuando el servidor dice que está en modo local (nunca en producción).
 */
export function AvisoCorreoLocal({ visible }: { visible?: boolean }) {
  if (!visible) return null;
  return (
    <p className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
      <Inbox className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
      <span>
        Modo local: el correo no se envió,{" "}
        <a href="/acceso/buzon-local" target="_blank" rel="noopener" className="font-medium underline">
          ábralo en el buzón local
        </a>
        .
      </span>
    </p>
  );
}

export function BotonPrincipal({ enviando, texto, textoEnviando }: { enviando: boolean; texto: string; textoEnviando: string }) {
  return (
    // Azul petróleo (menta-800), el tono del panel de marca: el blanco encima supera 7:1.
    <button
      type="submit"
      disabled={enviando}
      className="btn h-12 w-full justify-center bg-menta-800 text-white hover:bg-menta-700 disabled:cursor-wait disabled:opacity-70"
    >
      {enviando ? textoEnviando : texto}
    </button>
  );
}

export function EnlaceSecundario({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-sm text-ink-soft transition-colors duration-200 hover:text-menta-600 dark:hover:text-menta-300">
      <span className="link-underline">{children}</span>
    </Link>
  );
}
