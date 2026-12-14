"use client";

import { startTransition, useActionState } from "react";
import { useFormStatus } from "react-dom";
import {
  asignarMembresia,
  cambiarRolMembresia,
  quitarMembresia,
  reenviarInvitacion,
  restablecerClave,
  type Estado,
} from "../../lib/admin-acciones";
import { ETIQUETA_ROL_EMPRESA, ROLES_EMPRESA, type RolEmpresa } from "../../lib/portal-roles";
import { MensajeError } from "./Avisos";
import { CorreoEnviado } from "./CorreoEnviado";
import { borde, botonPeligro, botonSecundario, campo } from "./estilos";
import type { OpcionEmpresa } from "./FormUsuario";

const INICIAL: Estado = { ok: false, error: null };

/**
 * "Enviar enlace para restablecer" (cuenta con clave) o "Reenviar invitación"
 * (cuenta que aún no la eligió). En ninguno de los dos casos el panel ve una
 * clave: la persona la elige desde el enlace que le llega al correo.
 */
export function RestablecerClave({ id, tieneClave }: { id: number; tieneClave: boolean }) {
  const [estado, enviar, enviando] = useActionState(tieneClave ? restablecerClave : reenviarInvitacion, INICIAL);
  if (estado.ok) {
    return <CorreoEnviado titulo={tieneClave ? "Enlace enviado" : "Invitación reenviada"} mensaje={estado.mensaje} local={estado.correo?.local} />;
  }
  const pregunta = tieneClave
    ? "Se enviará a su correo un enlace para elegir una contraseña nueva. ¿Continuar?"
    : "Se reenviará la invitación y la anterior dejará de servir. ¿Continuar?";
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!confirm(pregunta)) return;
        const datos = new FormData(ev.currentTarget);
        startTransition(() => enviar(datos));
      }}
      className="space-y-3"
    >
      <input type="hidden" name="id" value={id} />
      <MensajeError texto={estado.error} />
      <button type="submit" disabled={enviando} className={botonSecundario}>
        {enviando ? "Enviando…" : tieneClave ? "Enviar enlace para restablecer" : "Reenviar invitación"}
      </button>
    </form>
  );
}

/** Botón que pide confirmación antes de enviar su formulario. */
function BotonConfirmar({ texto, pregunta, clase }: { texto: string; pregunta: string; clase: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(ev) => {
        if (!confirm(pregunta)) ev.preventDefault();
      }}
      className={clase}
    >
      {pending ? "…" : texto}
    </button>
  );
}

export function FormConfirmar({
  accion,
  campos,
  texto,
  pregunta,
  peligro = false,
}: {
  accion: (datos: FormData) => Promise<void>;
  campos: Record<string, string | number>;
  texto: string;
  pregunta: string;
  peligro?: boolean;
}) {
  return (
    <form action={accion}>
      {Object.entries(campos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <BotonConfirmar texto={texto} pregunta={pregunta} clase={peligro ? botonPeligro : botonSecundario} />
    </form>
  );
}

/** Selector de rol que guarda al cambiar. */
export function RolMembresia({ usuarioId, empresaId, rol }: { usuarioId: number; empresaId: number; rol: RolEmpresa }) {
  return (
    <form action={cambiarRolMembresia}>
      <input type="hidden" name="usuario_id" value={usuarioId} />
      <input type="hidden" name="empresa_id" value={empresaId} />
      <select
        name="rol"
        defaultValue={rol}
        aria-label="Rol en la empresa"
        onChange={(ev) => ev.currentTarget.form?.requestSubmit()}
        className={`${campo} border-[#d2d2d7] w-44`}
      >
        {ROLES_EMPRESA.map((r) => (
          <option key={r} value={r}>
            {ETIQUETA_ROL_EMPRESA[r]}
          </option>
        ))}
      </select>
    </form>
  );
}

export function QuitarMembresia({ usuarioId, empresaId, empresa }: { usuarioId: number; empresaId: number; empresa: string }) {
  return (
    <FormConfirmar
      accion={quitarMembresia}
      campos={{ usuario_id: usuarioId, empresa_id: empresaId }}
      texto="Quitar"
      pregunta={`¿Quitar el acceso a ${empresa}?`}
      peligro
    />
  );
}

export function AsignarMembresia({ usuarioId, empresas }: { usuarioId: number; empresas: OpcionEmpresa[] }) {
  const [estado, enviar, enviando] = useActionState(asignarMembresia, INICIAL);
  const e = estado.errores ?? {};
  if (!empresas.length) {
    return <p className="text-sm text-ink-soft">Ya pertenece a todas las empresas activas.</p>;
  }
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        const form = ev.currentTarget;
        const datos = new FormData(form);
        startTransition(() => enviar(datos));
      }}
      className="space-y-3"
    >
      <input type="hidden" name="usuario_id" value={usuarioId} />
      <div className="flex flex-wrap items-end gap-3">
        <select name="empresa_id" defaultValue="" aria-label="Empresa" className={`${campo} ${borde(e.empresa_id)} w-56`}>
          <option value="">Empresa…</option>
          {empresas.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nombre}
            </option>
          ))}
        </select>
        <select name="rol" defaultValue="" aria-label="Rol" className={`${campo} ${borde(e.rol)} w-44`}>
          <option value="">Rol…</option>
          {ROLES_EMPRESA.map((r) => (
            <option key={r} value={r}>
              {ETIQUETA_ROL_EMPRESA[r]}
            </option>
          ))}
        </select>
        <button type="submit" disabled={enviando} className={botonSecundario}>
          {enviando ? "Asignando…" : "Asignar"}
        </button>
      </div>
      <MensajeError texto={estado.error} />
    </form>
  );
}
