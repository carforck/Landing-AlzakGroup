"use client";

import { Inbox, Mail } from "lucide-react";

/**
 * Confirmación de un correo enviado desde el panel (invitación o enlace para
 * restablecer). Sustituye a la antigua clave temporal en pantalla: el panel ya
 * no ve ninguna clave, la persona la elige desde el enlace de su correo.
 *
 * En desarrollo el correo no sale: se avisa y se enlaza el buzón local.
 */
export function CorreoEnviado({ titulo, mensaje, local }: { titulo: string; mensaje?: string; local?: boolean }) {
  return (
    <div role="status" className="rounded-2xl border border-menta-200 bg-menta-50 p-6 dark:border-menta-900 dark:bg-menta-900/30">
      <div className="flex items-center gap-2 text-menta-900 dark:text-menta-100">
        <Mail className="size-4" strokeWidth={2.25} />
        <p className="font-semibold">{titulo}</p>
      </div>
      {mensaje ? <p className="mt-2 text-sm text-menta-900 dark:text-menta-100">{mensaje}</p> : null}
      {local ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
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
  );
}
