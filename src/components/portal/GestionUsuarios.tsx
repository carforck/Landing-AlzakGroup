"use client";

import { AlertCircle, CheckCircle2, Inbox, KeyRound, Mail, Pencil, Search, UserMinus, UserPlus, X } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { ETIQUETA_ROL_EMPRESA, ROLES_EMPRESA, type RolEmpresa } from "../../lib/portal-roles";
import {
  agregarPersona,
  cambiarRol,
  editarNombre,
  quitarAcceso,
  reenviarInvitacionPortal,
  restablecerClavePortal,
  type EstadoPortal,
} from "../../lib/portal-usuarios-acciones";

/**
 * Gestión de las personas de la empresa desde su portal: alta (por
 * invitación al correo), rol, quitar acceso y, si la persona sólo pertenece a
 * esta empresa, nombre y enlace para restablecer la clave.
 *
 * Los formularios se envían con onSubmit + startTransition y no con
 * `action={}`: React vacía el formulario al terminar una acción y se perdería
 * lo escrito cuando falla la validación.
 */

export type MiembroVista = {
  id: number;
  nombre: string;
  correo: string;
  rol: RolEmpresa;
  activo: boolean;
  debeCambiarClave: boolean;
  tieneClave: boolean;
  gestionable: boolean;
  esYo: boolean;
};

const INICIAL: EstadoPortal = { ok: false, error: null };

const campo =
  "h-11 w-full rounded-lg border bg-surface px-3 text-sm text-heading outline-none transition-colors focus:border-[var(--t-primario)]";
const borde = (e?: string) => (e ? "border-riesgo-alto" : "border-hairline");
const botonPrimario =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--t-primario)] px-5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50";
const botonSuave =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-heading hover:border-[var(--t-primario)] disabled:opacity-50";

export function AvisoError({ texto }: { texto: string | null | undefined }) {
  if (!texto) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-700" strokeWidth={2.25} />
      <span>{texto}</span>
    </p>
  );
}

/**
 * Aviso de desarrollo: el correo quedó en el buzón local. Sólo aparece cuando
 * el servidor dice que está en modo local (nunca en producción).
 */
export function AvisoLocal({ visible }: { visible?: boolean }) {
  if (!visible) return null;
  return (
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
  );
}

export function Ok({ texto }: { texto: string | null | undefined }) {
  if (!texto) return null;
  return (
    <p role="status" className="flex items-start gap-2 rounded-xl bg-[var(--t-suave)] px-4 py-3 text-sm text-[var(--t-profundo)]">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
      <span>{texto}</span>
    </p>
  );
}

function Estado({ m }: { m: MiembroVista }) {
  if (!m.activo) return <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink-soft">Inactivo</span>;
  if (!m.tieneClave || m.debeCambiarClave) {
    return (
      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
        {m.tieneClave ? "Clave temporal" : "Invitación pendiente"}
      </span>
    );
  }
  return <span className="rounded-full bg-[var(--t-suave)] px-2.5 py-0.5 text-xs font-medium text-[var(--t-profundo)]">Activo</span>;
}

// ── Alta ────────────────────────────────────────────────────────────────

function FormAlta({ slug, alTerminar }: { slug: string; alTerminar: (otra: boolean) => void }) {
  const [estado, enviar, enviando] = useActionState(agregarPersona, INICIAL);
  const e = estado.errores ?? {};

  if (estado.ok) {
    return (
      <div className="space-y-4">
        <Ok texto={estado.mensaje} />
        <AvisoLocal visible={estado.correo?.local} />
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => alTerminar(true)} className={botonPrimario}>
            <UserPlus className="size-4" strokeWidth={2} />
            Agregar otra
          </button>
          <button
            type="button"
            onClick={() => alTerminar(false)}
            className="inline-flex h-11 items-center rounded-lg px-4 text-sm text-ink-soft hover:text-heading"
          >
            Listo
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        const datos = new FormData(ev.currentTarget);
        startTransition(() => enviar(datos));
      }}
      className="space-y-5"
    >
      <input type="hidden" name="empresa" value={slug} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_14rem]">
        <label className="block text-xs font-medium text-ink-soft">
          Nombre completo
          <input name="nombre" required autoComplete="off" className={`${campo} ${borde(e.nombre)} mt-1.5`} />
          {e.nombre ? <span className="mt-1 block text-xs text-riesgo-alto">{e.nombre}</span> : null}
        </label>
        <label className="block text-xs font-medium text-ink-soft">
          Correo (con él ingresa)
          <input name="correo" type="email" required autoComplete="off" className={`${campo} ${borde(e.correo)} mt-1.5`} />
          {e.correo ? <span className="mt-1 block text-xs text-riesgo-alto">{e.correo}</span> : null}
        </label>
        <label className="block text-xs font-medium text-ink-soft sm:col-span-2 lg:col-span-1">
          Rol en la empresa
          <select name="rol" defaultValue="" className={`${campo} ${borde(e.rol)} mt-1.5`}>
            <option value="">Elija…</option>
            {ROLES_EMPRESA.map((r) => (
              <option key={r} value={r}>
                {ETIQUETA_ROL_EMPRESA[r]}
              </option>
            ))}
          </select>
          {e.rol ? <span className="mt-1 block text-xs text-riesgo-alto">{e.rol}</span> : null}
        </label>
      </div>
      <p className="text-xs leading-relaxed text-ink-soft">
        Si la persona no tiene cuenta, se crea y le llega una invitación a su correo para elegir su contraseña (vence en
        72 horas). Si ya tiene cuenta en la plataforma, solo se le da acceso a esta empresa y conserva su clave.
      </p>
      <AvisoError texto={estado.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={enviando} className={botonPrimario}>
          {enviando ? "Guardando…" : "Agregar persona"}
        </button>
        <button
          type="button"
          onClick={() => alTerminar(false)}
          className="inline-flex h-11 items-center rounded-lg px-4 text-sm text-ink-soft hover:text-heading"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

// ── Una persona ─────────────────────────────────────────────────────────

type Op = "rol" | "quitar" | "clave" | "nombre" | "invitar";
type EstadoFila = EstadoPortal & { op?: Op };

const ACCION: Record<Op, (p: EstadoPortal, d: FormData) => Promise<EstadoPortal>> = {
  rol: cambiarRol,
  quitar: quitarAcceso,
  clave: restablecerClavePortal,
  nombre: editarNombre,
  invitar: reenviarInvitacionPortal,
};

function FilaMiembro({ m, slug }: { m: MiembroVista; slug: string }) {
  const [editando, setEditando] = useState(false);
  const [rolPedido, setRolPedido] = useState<RolEmpresa>(m.rol);

  // Un solo estado por fila: el aviso que se ve es siempre el de la última acción.
  const [estado, enviar, enviando] = useActionState(async (prev: EstadoFila, datos: FormData): Promise<EstadoFila> => {
    const op = datos.get("op") as Op;
    const r = await ACCION[op](prev, datos);
    if (op === "nombre" && r.ok) setEditando(false);
    return { ...r, op };
  }, INICIAL as EstadoFila);

  const lanzar = (op: Op, extra: Record<string, string> = {}) => {
    const datos = new FormData();
    datos.set("empresa", slug);
    datos.set("usuario_id", String(m.id));
    datos.set("op", op);
    for (const [k, v] of Object.entries(extra)) datos.set(k, v);
    if (op !== "rol") setRolPedido(m.rol);
    startTransition(() => enviar(datos));
  };

  // Mientras se guarda se ve el rol elegido; al terminar, el que diga la base
  // (si el cambio se rechazó, vuelve solo al anterior).
  const rolVisible = enviando ? rolPedido : m.rol;

  return (
    <li className="px-5 py-4 sm:px-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          {editando ? (
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                const nombre = String(new FormData(ev.currentTarget).get("nombre") ?? "");
                lanzar("nombre", { nombre });
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                name="nombre"
                defaultValue={m.nombre}
                autoFocus
                aria-label="Nombre completo"
                className={`${campo} ${borde(estado.op === "nombre" ? estado.errores?.nombre : undefined)} h-9 min-w-0 flex-1 sm:w-72 sm:flex-none`}
              />
              <button type="submit" disabled={enviando} className={botonSuave}>
                Guardar
              </button>
              <button type="button" onClick={() => setEditando(false)} className={botonSuave} aria-label="Cancelar">
                <X className="size-3.5" />
              </button>
            </form>
          ) : (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-heading">
              <span className="break-words">{m.nombre}</span>
              {m.esYo ? <span className="text-xs font-normal text-ink-soft">(usted)</span> : null}
              <Estado m={m} />
            </p>
          )}
          <p className="mt-0.5 text-sm break-all text-ink-soft">{m.correo}</p>
        </div>

        <label className="flex items-center gap-2 text-xs text-ink-soft md:shrink-0">
          <span className="md:sr-only">Rol</span>
          <select
            value={rolVisible}
            disabled={enviando}
            aria-label={`Rol de ${m.nombre}`}
            onChange={(ev) => {
              const rol = ev.currentTarget.value as RolEmpresa;
              setRolPedido(rol);
              lanzar("rol", { rol });
            }}
            className={`${campo} border-hairline h-10 w-full md:w-44`}
          >
            {ROLES_EMPRESA.map((r) => (
              <option key={r} value={r}>
                {ETIQUETA_ROL_EMPRESA[r]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {/* Quien no ha elegido contraseña: se le reenvía la invitación (anula la anterior). */}
        {m.activo && !m.tieneClave ? (
          <button type="button" disabled={enviando} onClick={() => lanzar("invitar")} className={botonSuave}>
            <Mail className="size-3.5" strokeWidth={2} />
            Reenviar invitación
          </button>
        ) : null}
        {m.gestionable ? (
          <>
            {editando ? null : (
              <button type="button" onClick={() => setEditando(true)} disabled={enviando} className={botonSuave}>
                <Pencil className="size-3.5" strokeWidth={2} />
                Editar nombre
              </button>
            )}
            {m.activo && m.tieneClave ? (
              <button
                type="button"
                disabled={enviando}
                onClick={() => {
                  if (confirm(`Se enviará a ${m.correo} un enlace para elegir una contraseña nueva. ¿Continuar?`)) lanzar("clave");
                }}
                className={botonSuave}
              >
                <KeyRound className="size-3.5" strokeWidth={2} />
                Enviar enlace para restablecer
              </button>
            ) : null}
          </>
        ) : (
          <span className="text-xs text-ink-soft">Nombre y clave: pídalo a soporte de ALZAK (tiene acceso a otras empresas).</span>
        )}
        {m.esYo ? null : (
          <button
            type="button"
            disabled={enviando}
            onClick={() => {
              if (confirm(`¿Quitar el acceso de ${m.nombre} a esta empresa? Su cuenta no se borra.`)) lanzar("quitar");
            }}
            className={`${botonSuave} text-red-700 hover:border-red-300 sm:ml-auto`}
          >
            <UserMinus className="size-3.5" strokeWidth={2} />
            Quitar acceso
          </button>
        )}
      </div>

      {enviando ? null : (
        <div className="mt-3 space-y-3 empty:hidden">
          <AvisoError texto={estado.error} />
          <Ok texto={estado.mensaje} />
          <AvisoLocal visible={estado.correo?.local} />
        </div>
      )}
    </li>
  );
}

// ── Lista ───────────────────────────────────────────────────────────────

export function GestionUsuarios({ slug, miembros }: { slug: string; miembros: MiembroVista[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [alta, setAlta] = useState(false);
  // Cambiar la llave remonta el formulario de alta y vacía su estado.
  const [llaveAlta, setLlaveAlta] = useState(0);

  const q = busqueda.trim().toLowerCase();
  const visibles = q ? miembros.filter((m) => `${m.nombre} ${m.correo}`.toLowerCase().includes(q)) : miembros;
  const admins = miembros.filter((m) => m.rol === "admin" && m.activo).length;

  return (
    <div className="space-y-6">
      {alta ? (
        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
          <h2 className="font-semibold text-heading">Agregar persona</h2>
          <div className="mt-4">
            <FormAlta
              key={llaveAlta}
              slug={slug}
              alTerminar={(otra) => {
                setLlaveAlta((n) => n + 1);
                setAlta(otra);
              }}
            />
          </div>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-hairline bg-surface">
        <div className="flex flex-col gap-3 border-b border-hairline px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <label className="relative block w-full sm:max-w-xs">
            <span className="sr-only">Buscar por nombre o correo</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" strokeWidth={2} />
            <input
              type="search"
              value={busqueda}
              onChange={(ev) => setBusqueda(ev.currentTarget.value)}
              placeholder="Buscar por nombre o correo"
              className={`${campo} border-hairline h-10 pl-9`}
            />
          </label>
          {alta ? null : (
            <button type="button" onClick={() => setAlta(true)} className={`${botonPrimario} h-10`}>
              <UserPlus className="size-4" strokeWidth={2} />
              Agregar persona
            </button>
          )}
        </div>

        {visibles.length ? (
          <ul className="divide-y divide-hairline">
            {visibles.map((m) => (
              <FilaMiembro key={m.id} m={m} slug={slug} />
            ))}
          </ul>
        ) : (
          <p className="px-6 py-10 text-center text-sm text-ink-soft">
            {miembros.length ? "Nadie coincide con la búsqueda." : "Todavía no hay personas con acceso a esta empresa."}
          </p>
        )}

        <p className="border-t border-hairline px-5 py-3 text-xs text-ink-soft sm:px-6">
          {miembros.length} {miembros.length === 1 ? "persona" : "personas"} · {admins}{" "}
          {admins === 1 ? "administrador activo" : "administradores activos"}
        </p>
      </section>
    </div>
  );
}
