"use client";

import { useRef } from "react";
import { Download, ShieldAlert } from "lucide-react";
import { botonPrimario, botonSecundario } from "./estilos";

/**
 * Botón de descarga de la copia de un centro, con una confirmación que
 * explica el riesgo antes de bajar. Se usa un <dialog> nativo: atrapa el foco,
 * se cierra con Escape y no necesita librerías.
 *
 * La descarga es un enlace normal: el navegador reenvía la clave de /admin y
 * guarda el archivo por su cuenta, sin pasar el contenido por React.
 */
export function DescargarRespaldo({
  empresaId,
  nombre,
  esquema,
  habilitada,
}: {
  empresaId: number;
  nombre: string;
  esquema: string;
  habilitada: boolean;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        className={`${botonSecundario} w-full gap-2 sm:w-auto`}
        disabled={!habilitada}
        title={habilitada ? undefined : "Descarga apagada"}
        onClick={() => dialogo.current?.showModal()}
      >
        <Download className="size-4" strokeWidth={2.25} />
        Descargar copia (.sql.gz)
      </button>

      <dialog
        ref={dialogo}
        aria-labelledby={`respaldo-titulo-${empresaId}`}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-hairline bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/35 backdrop:backdrop-blur-[2px]"
      >
        <div className="p-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-riesgo-alto" strokeWidth={2} />
            <div>
              <h2 id={`respaldo-titulo-${empresaId}`} className="font-semibold text-heading">
                Descargar copia de {nombre}
              </h2>
              <p className="mt-1 font-mono text-xs text-ink-soft">{esquema}</p>
            </div>
          </div>
          <ul className="mt-4 list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink-soft">
            <li>
              El archivo trae <strong className="text-heading">todos los datos personales y de salud</strong> de los pacientes
              del centro y las cuentas de usuario (Ley 1581 de 2012).
            </li>
            <li>Guárdelo en un lugar seguro y cifrado. No lo envíe por correo ni por chat ni lo suba a carpetas compartidas.</li>
            <li>Bórrelo cuando ya no lo necesite.</li>
            <li>La descarga queda registrada en la auditoría con su usuario.</li>
          </ul>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className={botonSecundario} onClick={() => dialogo.current?.close()}>
              Cancelar
            </button>
            <a
              href={`/admin/respaldos/${empresaId}/descargar`}
              className={`${botonPrimario} gap-2`}
              onClick={() => dialogo.current?.close()}
            >
              <Download className="size-4" strokeWidth={2.25} />
              Entiendo, descargar
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}
