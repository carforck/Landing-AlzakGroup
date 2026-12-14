import { AlertCircle, AlertTriangle, CheckCircle2, Database } from "lucide-react";

/** Falta la conexión a la base central (variables PORTAL_DB_*). */
export function SinConexion({ faltan }: { faltan: string[] }) {
  return (
    <div className="flex items-start gap-4 rounded-2xl border border-hairline bg-surface p-7">
      <Database className="mt-0.5 size-5 shrink-0 text-menta-600" strokeWidth={2} />
      <div>
        <p className="font-semibold text-heading">Base central sin configurar</p>
        <p className="mt-2 text-sm text-ink-soft">Faltan estas variables de entorno:</p>
        <ul className="mt-3 space-y-1 font-mono text-xs text-heading">
          {faltan.map((k) => (
            <li key={k}>{k}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function ErrorConsulta({ mensaje }: { mensaje: string }) {
  return (
    <div className="flex items-start gap-4 rounded-2xl border border-hairline bg-surface p-7">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-riesgo-alto" strokeWidth={2} />
      <div>
        <p className="font-semibold text-heading">No se pudo consultar la base central</p>
        <p className="mt-2 font-mono text-xs break-all text-ink-soft">{mensaje}</p>
      </div>
    </div>
  );
}

export function MensajeError({ texto }: { texto: string | null }) {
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

export function MensajeOk({ texto }: { texto: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-menta-200 bg-menta-50 p-4 dark:border-menta-900 dark:bg-menta-900/30"
    >
      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-menta-700 dark:text-menta-300" strokeWidth={2.25} />
      <p className="text-sm text-menta-900 dark:text-menta-100">{texto}</p>
    </div>
  );
}
