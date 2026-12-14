"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { confirmarCodigoPuente, enviarCodigoPuente, type EstadoPuente } from "../../lib/acceso-acciones";
import { Alerta, AutorizaDatos, AvisoCorreoLocal, BotonPrincipal, Campo, Encabezado, Hecho } from "./piezas";

/**
 * Los dos pasos del puente en una sola pantalla: correo + autorización y,
 * después, el código de 6 dígitos. Un único estado de acción para los dos,
 * porque la respuesta de cada uno decide cuál se ve.
 *
 * Se envía con onSubmit + startTransition y no con `action={}`: React vacía
 * el formulario al terminar una acción y, si el correo tenía un error, la
 * persona tendría que volver a escribirlo.
 */
export function FormPuente({
  usuario,
  empresas,
  sugerencia,
  inicial,
}: {
  usuario: string;
  empresas: { nombre: string; rol: string }[];
  sugerencia: string | null;
  inicial: EstadoPuente;
}) {
  const [estado, enviar, enviando] = useActionState(async (prev: EstadoPuente, datos: FormData) => {
    return datos.get("paso") === "codigo" ? confirmarCodigoPuente(prev, datos) : enviarCodigoPuente(prev, datos);
  }, inicial);
  // "Usar otro correo" vuelve al primer paso sin tocar el servidor.
  const [otroCorreo, setOtroCorreo] = useState(false);
  const [estadoVisto, setEstadoVisto] = useState(estado);
  if (estadoVisto !== estado) {
    setEstadoVisto(estado);
    setOtroCorreo(false);
  }
  const e = estado.errores ?? {};
  const paso = otroCorreo ? "correo" : estado.paso;

  const lanzar = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    startTransition(() => enviar(datos));
  };

  return (
    <div className="w-full max-w-md">
      <Encabezado eyebrow="Ingreso con correo" titulo="Desde ahora entrará con su correo">
        <p>
          Validamos su usuario <strong className="font-semibold text-heading">{usuario}</strong> de la aplicación anterior.
          Para seguir, registre su correo: con él y su misma contraseña ingresará de aquí en adelante, y podrá recuperarla
          si la olvida.
        </p>
        <ul className="space-y-1">
          {empresas.map((x) => (
            <li key={x.nombre} className="text-heading">
              {x.nombre} <span className="text-ink-soft">· {x.rol}</span>
            </li>
          ))}
        </ul>
      </Encabezado>

      {paso === "correo" ? (
        <form onSubmit={lanzar} noValidate className="mt-8 space-y-5">
          <input type="hidden" name="paso" value="correo" />
          <Campo
            nombre="correo"
            etiqueta="Su correo"
            tipo="email"
            autoComplete="email"
            inputMode="email"
            placeholder="nombre@institucion.com"
            defecto={estado.correo}
            error={e.correo}
            ayuda={sugerencia ? `En otra empresa usted ya ingresa con ${sugerencia}. Si es su correo, escríbalo aquí.` : undefined}
          />
          <AutorizaDatos error={e.autoriza} />
          <Alerta texto={estado.error} />
          <BotonPrincipal enviando={enviando} texto="Enviar código" textoEnviando="Enviando…" />
        </form>
      ) : (
        <form onSubmit={lanzar} noValidate className="mt-8 space-y-5">
          <input type="hidden" name="paso" value="codigo" />
          <p className="text-sm leading-relaxed text-ink-soft dark:text-body" role="status">
            Enviamos un código de 6 dígitos a <strong className="font-semibold break-all text-heading">{estado.correo}</strong>.
            Vence en 10 minutos.
          </p>
          <AvisoCorreoLocal visible={estado.local} />
          <Campo
            nombre="codigo"
            etiqueta="Código de verificación"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            error={e.codigo}
            autoFocus
          />
          <Alerta texto={estado.error} />
          <BotonPrincipal enviando={enviando} texto="Confirmar y entrar" textoEnviando="Verificando…" />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setOtroCorreo(true)}
              className="inline-flex min-h-10 items-center text-sm text-ink-soft hover:text-menta-600 dark:hover:text-menta-300"
            >
              <span className="link-underline">Usar otro correo o pedir otro código</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function PuenteVencido() {
  return (
    <div className="w-full max-w-md">
      <Encabezado eyebrow="Ingreso con correo" titulo="Su verificación venció">
        <p>Por seguridad, este paso dura unos minutos. Vuelva a ingresar con su usuario y contraseña de siempre para continuar.</p>
      </Encabezado>
      <Link href="/acceso" className="btn mt-8 h-12 w-full justify-center bg-menta-800 text-white hover:bg-menta-700">
        Volver al ingreso
      </Link>
    </div>
  );
}

/** Tras el puente hacia un correo que ya tenía cuenta: conserva su contraseña central. */
export function MigracionLista({ empresas, destino }: { empresas: string[]; destino: string }) {
  return (
    <div className="w-full max-w-md">
      <Encabezado eyebrow="Cuenta actualizada" titulo="Ya puede entrar con su correo" />
      <div className="mt-6 space-y-5">
        <Hecho>
          Ya tenía una cuenta con este correo. Le agregamos el acceso a {empresas.join(", ") || "su empresa"} y conserva la
          contraseña de esa cuenta, no la de la aplicación anterior.
        </Hecho>
        <Link href={destino} className="btn h-12 w-full justify-center bg-menta-800 text-white hover:bg-menta-700">
          Ir a mi portal
        </Link>
      </div>
    </div>
  );
}
