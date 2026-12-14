import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { correosLocales } from "../../../src/lib/correo";

export const metadata: Metadata = {
  title: "Buzón local",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Buzón de desarrollo: los correos que el portal "envió" en local (códigos,
 * enlaces de recuperar e invitar) para poder probar los flujos sin mandar
 * nada a internet.
 *
 * SÓLO en `next dev`. `next build` fija NODE_ENV=production, así que en
 * cualquier despliegue esta página responde 404 (y `correosLocales` además
 * devuelve vacío). Los mensajes llevan enlaces de un solo uso: nunca deben
 * poder verse fuera del equipo de quien desarrolla.
 */
export default async function BuzonLocalPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  const correos = await correosLocales();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <p className="eyebrow">Solo desarrollo</p>
      <h1 className="display mt-4 text-[1.75rem] text-heading">Buzón local</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-soft">
        Correos que el portal habría enviado. En local no sale nada a internet: quedan aquí. Recargue para ver los nuevos.
      </p>

      {correos.length ? (
        <ul className="mt-8 space-y-5">
          {correos.map((c) => {
            const enlaces = c.texto.match(/https?:\/\/\S+/g) ?? [];
            const codigo = c.tipo === "codigo_puente" ? c.texto.match(/Código: (\d{6})/)?.[1] : null;
            return (
              <li key={c.id} className="min-w-0 rounded-2xl border border-hairline bg-surface p-5" data-correo={c.id} data-para={c.para} data-tipo={c.tipo}>
                <p className="text-xs text-ink-soft">
                  {c.creado} UTC · {c.tipo}
                </p>
                <p className="mt-1 font-semibold break-words text-heading">{c.asunto}</p>
                <p className="text-sm break-all text-ink-soft">Para: {c.para}</p>
                {codigo ? (
                  <p className="mt-3 font-mono text-2xl tracking-[0.3em] text-heading" data-codigo={codigo}>
                    {codigo}
                  </p>
                ) : null}
                {enlaces.map((u) => (
                  <a key={u} href={u} className="mt-3 block text-sm font-medium break-all text-menta-700 underline dark:text-menta-300" data-enlace>
                    {u}
                  </a>
                ))}
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-ink-soft">Texto completo</summary>
                  <pre className="mt-2 text-xs whitespace-pre-wrap text-heading">{c.texto}</pre>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-8 rounded-xl bg-surface-muted p-4 text-sm text-ink-soft">Todavía no hay correos.</p>
      )}
    </main>
  );
}
