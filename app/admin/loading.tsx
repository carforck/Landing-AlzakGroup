/**
 * Esqueleto mientras la consulta viaja a la base.
 *
 * Next lo muestra automáticamente al navegar entre secciones de administración.
 * Reproduce la silueta del Inicio (cabecera del reporte, tres cifras, franja
 * de último registro por centro, gráfica con la tabla al lado y el arranque
 * de la sección de gestión) en lugar de un girador centrado: así el contenido
 * aterriza donde ya estaba el hueco y la página no da un salto al llegar los
 * datos. Lo que queda más abajo no se dibuja: no se ve sin desplazarse.
 *
 * Importa porque estas consultas no son instantáneas: son cinco esquemas en un
 * servidor de un núcleo.
 */
function Bloque({ className = "" }: { className?: string }) {
  return <div className={`admin-esqueleto rounded-md ${className}`} />;
}

export default function CargandoAdmin() {
  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9" aria-busy="true" aria-live="polite">
      <span className="sr-only">Consultando los datos de los centros…</span>

      <div className="mx-auto max-w-6xl">
        {/* Cabecera: título, subtítulo con la fecha y accesos rápidos discretos. */}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <Bloque className="h-8 w-64 max-w-full" />
            <Bloque className="mt-2 h-3.5 w-96 max-w-full" />
          </div>
          <div className="flex gap-2">
            <Bloque className="h-7 w-28 rounded-lg" />
            <Bloque className="h-7 w-28 rounded-lg" />
          </div>
        </div>

        {/* Tres cifras con icono. */}
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="mac-grupo flex items-start gap-3.5 p-4">
              <Bloque className="size-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1">
                <Bloque className="h-3 w-24" />
                <Bloque className="mt-2 h-7 w-20" />
                <Bloque className="mt-2 h-2.5 w-36 max-w-full" />
              </div>
            </div>
          ))}
        </div>

        {/* Franja de último registro por centro. */}
        <div className="mac-grupo mt-3 overflow-hidden">
          <div className="border-b border-[var(--mac-separador)] px-4 py-3">
            <Bloque className="h-3.5 w-44" />
          </div>
          <div className="flex gap-3 overflow-hidden px-4 py-3.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="shrink-0 basis-[78%] border-l-[3px] border-black/[0.06] pl-3 sm:basis-[13rem] lg:shrink lg:grow lg:basis-[11.5rem]">
                <Bloque className="h-3.5 w-20" />
                <Bloque className="mt-2.5 h-4 w-24 rounded-full" />
                <Bloque className="mt-2 h-2.5 w-36 max-w-full" />
                <Bloque className="mt-2.5 h-4 w-40 max-w-full" />
              </div>
            ))}
          </div>
        </div>

        {/* Gráfica de evolución y tabla de totales. */}
        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="mac-grupo p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <Bloque className="h-4 w-56 max-w-full" />
              <Bloque className="h-8 w-48 rounded-lg" />
            </div>
            <Bloque className="mt-4 h-6 w-72 max-w-full rounded-full" />
            <Bloque className="mt-4 h-[240px] w-full rounded-lg sm:h-[300px]" />
          </div>
          <div className="mac-grupo p-4">
            <Bloque className="h-4 w-44" />
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Bloque key={i} className="mt-5 h-3 w-full" />
            ))}
          </div>
        </div>

        {/* Arranque de la sección de gestión. */}
        <div className="mt-12 border-t border-[var(--mac-separador)] pt-8">
          <Bloque className="h-5 w-56" />
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className={`mac-grupo p-3.5 ${i === 2 ? "col-span-2 sm:col-span-1" : ""}`}>
                <Bloque className="h-3 w-24" />
                <Bloque className="mt-3 h-6 w-16" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
