"use client";

import { startTransition, useActionState } from "react";
import {
  aceptarInvitacion,
  pedirRecuperacion,
  restablecerConToken,
  type EstadoClave,
  type EstadoRecuperar,
} from "../../lib/acceso-acciones";
import { Alerta, AutorizaDatos, AvisoCorreoLocal, BotonPrincipal, Campo, ClavesNuevas, EnlaceSecundario, Encabezado, Hecho } from "./piezas";

/**
 * Formularios de recuperar, restablecer y aceptar invitación. Todos se
 * envían con onSubmit + startTransition para no perder lo escrito cuando la
 * validación falla (React vacía el formulario al terminar una `action`).
 */

function alEnviar(enviar: (d: FormData) => void) {
  return (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    startTransition(() => enviar(datos));
  };
}

export function FormRecuperar() {
  const [estado, enviar, enviando] = useActionState(pedirRecuperacion, { ok: false, error: null } as EstadoRecuperar);
  const e = estado.errores ?? {};

  if (estado.ok) {
    return (
      <div className="w-full max-w-md">
        <Encabezado eyebrow="Recuperar contraseña" titulo="Revise su correo" />
        <div className="mt-6 space-y-5">
          {/* Misma respuesta exista o no la cuenta: no se confirma qué correos están registrados. */}
          <Hecho>
            Si el correo está registrado y activo, le llegará un enlace para elegir una contraseña nueva. Vence en 30
            minutos y sirve una sola vez. Si no le llega, revise la carpeta de correo no deseado.
          </Hecho>
          <AvisoCorreoLocal visible={estado.local} />
          <EnlaceSecundario href="/acceso">Volver al ingreso</EnlaceSecundario>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <Encabezado eyebrow="Recuperar contraseña" titulo="¿Olvidó su contraseña?">
        <p>Escriba el correo con el que ingresa y le enviaremos un enlace para elegir una nueva.</p>
        <p>
          Si todavía entra con un usuario de la aplicación anterior (sin correo), pida el cambio al administrador de su
          empresa.
        </p>
      </Encabezado>
      <form onSubmit={alEnviar(enviar)} noValidate className="mt-8 space-y-5">
        <Campo nombre="correo" etiqueta="Correo" tipo="email" autoComplete="email" inputMode="email" placeholder="nombre@institucion.com" error={e.correo} autoFocus />
        <Alerta texto={estado.error} />
        <BotonPrincipal enviando={enviando} texto="Enviar enlace" textoEnviando="Enviando…" />
        <div className="flex justify-center">
          <EnlaceSecundario href="/acceso">Volver al ingreso</EnlaceSecundario>
        </div>
      </form>
    </div>
  );
}

export function FormRestablecer({ token, correo, minimo }: { token: string; correo: string; minimo: number }) {
  const [estado, enviar, enviando] = useActionState(restablecerConToken, { ok: false, error: null } as EstadoClave);
  return (
    <div className="w-full max-w-md">
      <Encabezado eyebrow="Recuperar contraseña" titulo="Elija una contraseña nueva">
        <p>
          Para <strong className="font-semibold break-all text-heading">{correo}</strong>. Al guardarla se cerrarán sus
          sesiones abiertas en otros equipos.
        </p>
      </Encabezado>
      <form onSubmit={alEnviar(enviar)} noValidate className="mt-8 space-y-5">
        <input type="hidden" name="token" value={token} />
        {/* Usuario oculto para que el gestor de contraseñas asocie la clave nueva a la cuenta. */}
        <input type="text" name="usuario" value={correo} autoComplete="username" readOnly hidden />
        <ClavesNuevas errores={estado.errores ?? {}} minimo={minimo} />
        <Alerta texto={estado.error} />
        <BotonPrincipal enviando={enviando} texto="Guardar contraseña" textoEnviando="Guardando…" />
      </form>
    </div>
  );
}

export function FormInvitacion({ token, correo, nombre, minimo }: { token: string; correo: string; nombre: string; minimo: number }) {
  const [estado, enviar, enviando] = useActionState(aceptarInvitacion, { ok: false, error: null } as EstadoClave);
  const e = estado.errores ?? {};
  return (
    <div className="w-full max-w-md">
      <Encabezado eyebrow="Invitación" titulo="Active su cuenta">
        <p>
          Ingresará con <strong className="font-semibold break-all text-heading">{correo}</strong>. Confirme su nombre y
          elija su contraseña.
        </p>
      </Encabezado>
      <form onSubmit={alEnviar(enviar)} noValidate className="mt-8 space-y-5">
        <input type="hidden" name="token" value={token} />
        <input type="text" name="usuario" value={correo} autoComplete="username" readOnly hidden />
        <Campo nombre="nombre" etiqueta="Nombre completo" autoComplete="name" defecto={nombre} error={e.nombre} />
        <ClavesNuevas errores={e} minimo={minimo} />
        <AutorizaDatos error={e.autoriza} />
        <Alerta texto={estado.error} />
        <BotonPrincipal enviando={enviando} texto="Activar y entrar" textoEnviando="Activando…" />
      </form>
    </div>
  );
}
