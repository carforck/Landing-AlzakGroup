import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Claves de la base central.
 *
 * scrypt con sal aleatoria, incluido en Node: no hace falta un módulo nativo
 * (argon2) que complique el despliegue en Vercel, y es una función pensada
 * para frenar ataques por fuerza bruta. Los parámetros viajan dentro del hash,
 * así que se pueden subir más adelante sin romper las claves ya guardadas.
 *
 * Formato: scrypt$N$r$p$sal$hash (sal y hash en base64url).
 */

const N = 16384;
const R = 8;
const P = 1;
const LARGO = 32;

function scrypt(clave: string, sal: Buffer, largo: number, opciones: ScryptOptions): Promise<Buffer> {
  return new Promise((ok, mal) => scryptCb(clave, sal, largo, opciones, (e, k) => (e ? mal(e) : ok(k))));
}

export async function hashClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const k = await scrypt(clave, sal, LARGO, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${sal.toString("base64url")}$${k.toString("base64url")}`;
}

export async function verificarClave(clave: string, guardado: string): Promise<boolean> {
  const [tipo, n, r, p, sal, hash] = guardado.split("$");
  if (tipo !== "scrypt" || !sal || !hash) return false;
  const esperado = Buffer.from(hash, "base64url");
  const k = await scrypt(clave, Buffer.from(sal, "base64url"), esperado.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return timingSafeEqual(k, esperado);
}

/**
 * Verifica una clave según cómo esté guardada. Las cuentas migradas de Shiny
 * traen `sha256(clave)` en hexadecimal sin sal ('sha256_heredado'): se compara
 * igual que el login viejo (src/lib/portal-db.ts) para que sigan entrando con
 * su clave de siempre, y quien llama debe rehacerla en scrypt en cuanto pueda.
 */
export async function verificarClaveSegunTipo(
  clave: string,
  guardado: string | null,
  tipo: "scrypt" | "sha256_heredado" | null,
): Promise<boolean> {
  if (!guardado) return false;
  if (tipo === "sha256_heredado") {
    const calculado = Buffer.from(createHash("sha256").update(clave).digest("hex"));
    const esperado = Buffer.from(guardado.trim().toLowerCase());
    return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
  }
  return verificarClave(clave, guardado);
}
