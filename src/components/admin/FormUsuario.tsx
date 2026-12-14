"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { guardarUsuario, type Estado } from "../../lib/admin-acciones";
import type { UsuarioFila } from "../../lib/portal-central";
import { ETIQUETA_ROL_EMPRESA, ETIQUETA_ROL_PLATAFORMA, ROLES_EMPRESA, ROLES_PLATAFORMA } from "../../lib/portal-roles";
import { MensajeError, MensajeOk } from "./Avisos";
import { CorreoEnviado } from "./CorreoEnviado";
import { borde, botonPrimario, campo, etiqueta, tarjeta } from "./estilos";

const INICIAL: Estado = { ok: false, error: null };

export type OpcionEmpresa = { id: number; nombre: string; activa: boolean };

/**
 * Alta y edición de una persona. En el alta se le asigna su primera empresa
 * (o un rol de ALZAK) y se le envía una invitación al correo para que elija su
 * clave; las demás empresas se agregan después desde su ficha.
 */
export function FormUsuario({
  usuario,
  empresas,
  empresaInicial,
}: {
  usuario?: UsuarioFila;
  empresas?: OpcionEmpresa[];
  /** Empresa ya elegida cuando se llega desde su ficha («Agregar persona»). */
  empresaInicial?: number;
}) {
  const [estado, enviar, enviando] = useActionState(guardarUsuario, INICIAL);
  const e = estado.errores ?? {};
  const err = (k: string) => (e[k] ? <span className="mt-1 block text-xs text-riesgo-alto">{e[k]}</span> : null);

  if (!usuario && estado.ok && estado.id) {
    return (
      <div className="space-y-5">
        <CorreoEnviado titulo={estado.correo ? "Invitación enviada" : "Usuario creado"} mensaje={estado.mensaje} local={estado.correo?.local} />
        <div className="flex flex-wrap gap-3">
          <Link href={`/admin/usuarios/${estado.id}`} className={botonPrimario}>
            Ver su ficha
          </Link>
          {/* Recarga la página para vaciar el estado del formulario. */}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-11 items-center rounded-lg px-4 text-sm text-ink-soft hover:text-heading"
          >
            Crear otro
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className={`${tarjeta} space-y-5 p-5 sm:p-6`}
      onSubmit={(ev) => {
        ev.preventDefault();
        const datos = new FormData(ev.currentTarget);
        startTransition(() => enviar(datos));
      }}
    >
      {usuario ? <input type="hidden" name="id" value={usuario.id} /> : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className={etiqueta}>Nombre completo</span>
          <input name="nombre" defaultValue={usuario?.nombre} required className={`${campo} ${borde(e.nombre)} mt-1.5`} />
          {err("nombre")}
        </label>
        <label className="block">
          <span className={etiqueta}>Correo (con él ingresa)</span>
          <input
            name="correo"
            type="email"
            defaultValue={usuario?.correo}
            required
            autoComplete="off"
            className={`${campo} ${borde(e.correo)} mt-1.5`}
          />
          {err("correo")}
        </label>
      </div>

      {usuario ? null : (
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className={etiqueta}>Empresa</span>
            <select name="empresa_id" defaultValue={empresaInicial ?? ""} className={`${campo} ${borde(e.empresa_id)} mt-1.5`}>
              <option value="">Ninguna (solo personal ALZAK)</option>
              {empresas
                ?.filter((x) => x.activa)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
            </select>
            {err("empresa_id")}
          </label>
          <label className="block">
            <span className={etiqueta}>Rol en la empresa</span>
            <select name="rol" defaultValue="" className={`${campo} ${borde(e.rol)} mt-1.5`}>
              <option value="">Elija…</option>
              {ROLES_EMPRESA.map((r) => (
                <option key={r} value={r}>
                  {ETIQUETA_ROL_EMPRESA[r]}
                </option>
              ))}
            </select>
            {err("rol")}
          </label>
        </div>
      )}

      <label className="block sm:max-w-[calc(50%-0.625rem)]">
        <span className={etiqueta}>Rol en ALZAK (solo personal interno)</span>
        <select name="rol_plataforma" defaultValue={usuario?.rol_plataforma ?? ""} className={`${campo} border-[#d2d2d7] mt-1.5`}>
          <option value="">Ninguno</option>
          {ROLES_PLATAFORMA.map((r) => (
            <option key={r} value={r}>
              {ETIQUETA_ROL_PLATAFORMA[r]}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-ink-soft">
          Da acceso a todas las empresas. No lo asigne a personal de los clientes.
        </span>
      </label>

      <MensajeError texto={estado.error} />
      {usuario && estado.ok && !enviando ? <MensajeOk texto="Cambios guardados." /> : null}
      <button type="submit" disabled={enviando} className={botonPrimario}>
        {enviando ? "Guardando…" : usuario ? "Guardar cambios" : "Crear usuario"}
      </button>
    </form>
  );
}
