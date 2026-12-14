import type { Metadata } from "next";
import { cookies } from "next/headers";
import { exigirAccesoPublicado, MarcoAcceso } from "../../../src/components/acceso/MarcoAcceso";
import { FormPuente, MigracionLista, PuenteVencido } from "../../../src/components/acceso/FormPuente";
import { COOKIE_AVISO_MIGRACION, COOKIE_PUENTE, type DatosPuente } from "../../../src/lib/ingreso";
import { leerCuenta } from "../../../src/lib/sesion";
import { codigoDelPuente, formatoToken, sha256, tokenVigente } from "../../../src/lib/ingreso-db";
import { ETIQUETA_ROL } from "../../../src/tenants/config";
import { correoLocal } from "../../../src/lib/correo";

export const metadata: Metadata = {
  title: "Ingreso con correo",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Puente desde Shiny: "Desde ahora entrará con su correo".
 *
 * Se llega aquí sólo tras validar usuario y clave de Shiny en /acceso, que
 * deja un token de corta duración en una cookie httpOnly (en la base, sólo su
 * hash). Nada de la URL decide qué cuenta se migra: si la cookie falta o el
 * token venció, se pide volver a ingresar.
 */
export default async function MigrarPage() {
  exigirAccesoPublicado();
  const almacen = await cookies();

  // Recién migrado hacia una cuenta que ya existía: se confirma con la sesión ya abierta.
  const aviso = almacen.get(COOKIE_AVISO_MIGRACION)?.value;
  const cuenta = aviso ? await leerCuenta() : null;
  if (aviso && cuenta) {
    let empresas: string[] = [];
    try {
      const v = JSON.parse(aviso);
      if (Array.isArray(v)) empresas = v.filter((x): x is string => typeof x === "string").slice(0, 10);
    } catch {
      // Cookie dañada: se muestra el aviso sin nombres.
    }
    return (
      <MarcoAcceso volver={{ href: "/acceso", texto: "Volver al ingreso" }}>
        <MigracionLista empresas={empresas} destino={cuenta.sesion ? `/portal/${cuenta.sesion.empresa}` : "/acceso/empresa"} />
      </MarcoAcceso>
    );
  }

  const token = almacen.get(COOKIE_PUENTE)?.value;
  const puente = formatoToken(token) ? await tokenVigente(sha256(token), "puente").catch(() => null) : null;
  const datos = puente?.datos as DatosPuente | null | undefined;

  if (!puente || !datos?.coincidencias?.length) {
    return (
      <MarcoAcceso volver={{ href: "/acceso", texto: "Volver al ingreso" }}>
        <PuenteVencido />
      </MarcoAcceso>
    );
  }

  // Si ya pidió un código y sigue vigente (recargó la página), se retoma en ese paso.
  const codigo = await codigoDelPuente(puente.id).catch(() => null);
  const empresas = datos.coincidencias.map((c) => ({ nombre: c.empresa, rol: ETIQUETA_ROL[c.rol] ?? c.rol }));

  return (
    <MarcoAcceso volver={{ href: "/acceso", texto: "Volver al ingreso" }}>
      <FormPuente
        usuario={datos.coincidencias[0].usuario}
        empresas={empresas}
        sugerencia={datos.sugerencia ?? null}
        inicial={codigo ? { paso: "codigo", error: null, correo: codigo.correo, local: correoLocal() } : { paso: "correo", error: null }}
      />
    </MarcoAcceso>
  );
}
