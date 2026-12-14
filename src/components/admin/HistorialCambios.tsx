import type { EventoAuditoria } from "../../lib/portal-central";

export function fechaHora(v: string) {
  const d = new Date(v.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Lista compacta de eventos de auditoría, para las fichas de empresa y usuario. */
export function HistorialCambios({ eventos }: { eventos: EventoAuditoria[] }) {
  if (!eventos.length) return <p className="mt-4 text-sm text-ink-soft">Sin cambios registrados.</p>;
  return (
    <ol className="mt-4 divide-y divide-hairline">
      {eventos.map((e) => (
        <li key={e.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3 text-sm">
          <time className="w-40 shrink-0 text-xs text-ink-soft tabular-nums">{fechaHora(e.fecha)}</time>
          <span className="flex-1 text-heading">{e.resumen}</span>
          <span className="font-mono text-xs text-ink-soft">{e.actor}</span>
        </li>
      ))}
    </ol>
  );
}
