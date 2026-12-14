"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { CornerDownLeft, Plus, Search, UserPlus, type LucideIcon } from "lucide-react";
import { GRUPOS } from "./navegacion";

/**
 * Búsqueda rápida al estilo Spotlight (⌘K / Ctrl+K).
 *
 * Lleva a cualquier sección, a las dos altas más comunes y, si lo escrito no
 * es una sección, busca personas con ese texto. Se maneja entera con el
 * teclado: flechas, Intro y Esc.
 */
type Opcion = { id: string; titulo: string; detalle: string; icono: LucideIcon; href: string; claves: string };

const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const FIJAS: Opcion[] = [
  { id: "nueva-empresa", titulo: "Nueva empresa", detalle: "Acción", icono: Plus, href: "/admin/empresas/nueva", claves: "crear cliente" },
  { id: "nuevo-usuario", titulo: "Nuevo usuario", detalle: "Acción", icono: UserPlus, href: "/admin/usuarios/nuevo", claves: "crear persona invitar" },
  ...GRUPOS.flatMap((g) =>
    g.secciones
      .filter((s) => s.href)
      .map((s) => ({ id: s.href!, titulo: s.titulo, detalle: g.titulo, icono: s.icono, href: s.href!, claves: s.claves ?? "" })),
  ),
];

export function PaletaComandos({ onCerrar }: { onCerrar: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [activa, setActiva] = useState(0);
  const lista = useRef<HTMLUListElement>(null);

  const opciones = useMemo(() => {
    const t = normal(q.trim());
    // Primero lo que empieza por lo escrito, luego lo que lo contiene en el
    // título y al final lo que sólo coincide por palabras clave.
    const puntaje = (o: Opcion) => {
      const titulo = normal(o.titulo);
      if (titulo.startsWith(t)) return 0;
      if (titulo.includes(t)) return 1;
      return normal(`${o.detalle} ${o.claves}`).includes(t) ? 2 : -1;
    };
    const base = t
      ? FIJAS.map((o) => [o, puntaje(o)] as const)
          .filter(([, n]) => n >= 0)
          .sort((x, y) => x[1] - y[1])
          .map(([o]) => o)
      : FIJAS;
    if (!t) return base;
    return [
      ...base,
      {
        id: "buscar",
        titulo: `Buscar «${q.trim()}» en usuarios`,
        detalle: "Búsqueda",
        icono: Search,
        href: `/admin/usuarios?q=${encodeURIComponent(q.trim())}`,
        claves: "",
      },
    ];
  }, [q]);

  const ir = (o: Opcion | undefined) => {
    if (!o) return;
    onCerrar();
    router.push(o.href);
  };

  const mover = (paso: number) => {
    const n = (activa + paso + opciones.length) % opciones.length;
    setActiva(n);
    lista.current?.children[n]?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="fixed inset-0 z-[70] flex justify-center px-4 pt-[14vh]" role="presentation">
      <button type="button" aria-label="Cerrar búsqueda" onClick={onCerrar} className="mac-velo absolute inset-0 bg-black/15" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Búsqueda rápida"
        className="mac-paleta relative h-fit w-full max-w-xl overflow-hidden rounded-2xl"
      >
        <div className="flex items-center gap-3 border-b border-[var(--mac-separador)] px-4">
          <Search className="size-5 shrink-0 text-ink-soft" strokeWidth={2} />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActiva(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                mover(1);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                mover(-1);
              } else if (e.key === "Enter") {
                e.preventDefault();
                ir(opciones[activa]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onCerrar();
              }
            }}
            placeholder="Ir a una sección, crear o buscar personas…"
            aria-label="Buscar"
            aria-controls="paleta-opciones"
            aria-activedescendant={opciones[activa] ? `paleta-${opciones[activa].id}` : undefined}
            className="h-14 w-full bg-transparent text-[17px] text-heading outline-none placeholder:text-[#a1a1a6]"
          />
        </div>

        <ul id="paleta-opciones" ref={lista} role="listbox" className="max-h-[52vh] overflow-y-auto p-1.5">
          {opciones.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-ink-soft">Sin resultados</li>
          ) : (
            opciones.map((o, i) => {
              const Icono = o.icono;
              const sel = i === activa;
              return (
                <li
                  key={o.id}
                  id={`paleta-${o.id}`}
                  role="option"
                  aria-selected={sel}
                  onMouseMove={() => setActiva(i)}
                  onClick={() => ir(o)}
                  className={`flex h-11 cursor-default items-center gap-3 rounded-lg px-2.5 text-[13px] ${
                    sel ? "bg-[var(--mac-acento)] text-white" : "text-heading"
                  }`}
                >
                  <span
                    className={`inline-flex size-7 items-center justify-center rounded-md ${
                      sel ? "bg-white/20 text-white" : "bg-menta-50 text-[var(--mac-acento)]"
                    }`}
                  >
                    <Icono className="size-4" strokeWidth={2} />
                  </span>
                  <span className="flex-1 font-medium">{o.titulo}</span>
                  <span className={sel ? "text-white/75" : "text-ink-soft"}>{o.detalle}</span>
                  {sel ? <CornerDownLeft className="size-3.5 text-white/80" /> : null}
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center gap-4 border-t border-[var(--mac-separador)] px-4 py-2 text-[11px] text-ink-soft">
          <span className="flex items-center gap-1.5">
            <kbd className="mac-tecla">↑</kbd>
            <kbd className="mac-tecla">↓</kbd> moverse
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="mac-tecla">↵</kbd> abrir
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="mac-tecla">esc</kbd> cerrar
          </span>
        </div>
      </div>
    </div>
  );
}
