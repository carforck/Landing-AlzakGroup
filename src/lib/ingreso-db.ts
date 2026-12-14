import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type mysql from "mysql2/promise";
import { poolCentral } from "./portal-central";
import type { RolEmpresa, RolPlataforma } from "./portal-roles";

/**
 * Datos del ingreso por correo en la base central (db/portal/004_ingreso_correo.sql):
 * tokens de un solo uso, límite de intentos, sesiones y consultas de cuenta.
 *
 * Regla común: ningún secreto se guarda en claro. Los tokens (cookie de
 * sesión, enlaces de recuperar e invitar, puente) se guardan como sha256; los
 * códigos de 6 dígitos, como HMAC con el token del puente de llave, porque un
 * sha256 de un número de 6 cifras se revierte probando el millón de opciones.
 */

type Conexion = mysql.Pool | mysql.PoolConnection;
const db = () => poolCentral();

// ── Tokens ──────────────────────────────────────────────────────────────

export function sha256(texto: string): string {
  return createHash("sha256").update(texto).digest("hex");
}

/** Token opaco: 32 bytes aleatorios en base64url (43 caracteres). */
export function nuevoToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: sha256(token) };
}

/** Código de 6 dígitos, con ceros a la izquierda. */
export function nuevoCodigo(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Hash del código ligado al token del puente: sin la cookie, la base no basta para revertirlo. */
export function hashCodigo(codigo: string, llave: string): string {
  return createHmac("sha256", llave).update(codigo).digest("hex");
}

/** Comparación de dos hashes hex en tiempo constante. */
export function mismosHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Un formato de token válido antes de ir a la base (evita consultas con basura). */
export function formatoToken(t: unknown): t is string {
  return typeof t === "string" && /^[A-Za-z0-9_-]{43}$/.test(t);
}

export type TipoToken = "recuperar" | "invitar" | "verificar_correo" | "puente";

export type TokenFila = {
  id: number;
  tipo: TipoToken;
  usuario_id: number | null;
  correo: string | null;
  datos: Record<string, unknown> | null;
  intentos: number;
};

export async function crearToken(
  c: Conexion,
  t: { hash: string; tipo: TipoToken; usuarioId?: number | null; correo?: string | null; datos?: unknown; minutos: number },
): Promise<number> {
  const [r] = await c.query<mysql.ResultSetHeader>(
    `INSERT INTO tokens (hash, tipo, usuario_id, correo, datos, expira)
     VALUES (?, ?, ?, ?, ?, NOW() + INTERVAL ? MINUTE)`,
    [t.hash, t.tipo, t.usuarioId ?? null, t.correo ?? null, t.datos === undefined ? null : JSON.stringify(t.datos), t.minutos],
  );
  return r.insertId;
}

function tokenDeFila(f: mysql.RowDataPacket): TokenFila {
  return {
    id: Number(f.id),
    tipo: f.tipo,
    usuario_id: f.usuario_id === null ? null : Number(f.usuario_id),
    correo: f.correo ?? null,
    // mysql2 ya entrega las columnas JSON como objeto.
    datos: (typeof f.datos === "string" ? JSON.parse(f.datos) : f.datos) ?? null,
    intentos: Number(f.intentos),
  };
}

/**
 * Token vigente (sin usar y sin vencer) por su hash y tipo. Con `bloquear`
 * lo toma con FOR UPDATE: dos envíos simultáneos del mismo enlace no pueden
 * usarlo dos veces.
 */
export async function tokenVigente(
  hash: string,
  tipo: TipoToken,
  c: Conexion = db(),
  bloquear = false,
): Promise<TokenFila | null> {
  const [filas] = await c.query<mysql.RowDataPacket[]>(
    `SELECT id, tipo, usuario_id, correo, datos, intentos FROM tokens
      WHERE hash = ? AND tipo = ? AND usado_en IS NULL AND expira > NOW()
      LIMIT 1${bloquear ? " FOR UPDATE" : ""}`,
    [hash, tipo],
  );
  return filas[0] ? tokenDeFila(filas[0]) : null;
}

export async function marcarUsado(c: Conexion, id: number): Promise<void> {
  await c.query("UPDATE tokens SET usado_en = NOW() WHERE id = ? AND usado_en IS NULL", [id]);
}

/** Anula los tokens pendientes de un tipo para una persona (al emitir uno nuevo o al usar uno). */
export async function anularTokens(c: Conexion, usuarioId: number, tipo: TipoToken): Promise<void> {
  await c.query("UPDATE tokens SET usado_en = NOW() WHERE usuario_id = ? AND tipo = ? AND usado_en IS NULL", [usuarioId, tipo]);
}

/** Código vigente más reciente de un puente. */
export async function codigoDelPuente(puenteId: number, c: Conexion = db(), bloquear = false) {
  const [filas] = await c.query<mysql.RowDataPacket[]>(
    `SELECT id, hash, correo, intentos FROM tokens
      WHERE tipo = 'verificar_correo' AND usado_en IS NULL AND expira > NOW()
        AND JSON_EXTRACT(datos, '$.puente_id') = ?
      ORDER BY id DESC LIMIT 1${bloquear ? " FOR UPDATE" : ""}`,
    [puenteId],
  );
  const f = filas[0];
  return f ? { id: Number(f.id), hash: String(f.hash), correo: String(f.correo), intentos: Number(f.intentos) } : null;
}

export async function codigosEmitidos(puenteId: number): Promise<number> {
  const [filas] = await db().query<mysql.RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM tokens WHERE tipo = 'verificar_correo' AND JSON_EXTRACT(datos, '$.puente_id') = ?",
    [puenteId],
  );
  return Number(filas[0].n);
}

/** Purga de lo vencido hace más de un día. Barata, se llama al emitir tokens o sesiones. */
export async function purgar(): Promise<void> {
  const p = db();
  await Promise.all([
    p.query("DELETE FROM tokens WHERE expira < NOW() - INTERVAL 1 DAY LIMIT 500"),
    p.query("DELETE FROM intentos_ingreso WHERE fecha < NOW() - INTERVAL 1 DAY LIMIT 500"),
    p.query("DELETE FROM sesiones WHERE expira < NOW() - INTERVAL 30 DAY LIMIT 500"),
  ]);
}

// ── Límite de intentos ──────────────────────────────────────────────────

export type TipoIntento = "cuenta" | "ip" | "envio";

export async function registrarIntento(llave: string, tipo: TipoIntento, exito: boolean): Promise<void> {
  await db().query("INSERT INTO intentos_ingreso (llave, tipo, exito) VALUES (?, ?, ?)", [llave.slice(0, 200), tipo, exito]);
}

/** Fallos (o envíos, si tipo = 'envio') de una llave en los últimos `minutos`. */
export async function intentosRecientes(llave: string, tipo: TipoIntento, minutos: number): Promise<number> {
  const [filas] = await db().query<mysql.RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM intentos_ingreso
      WHERE tipo = ? AND llave = ? AND exito = 0 AND fecha > NOW() - INTERVAL ? MINUTE`,
    [tipo, llave.slice(0, 200), minutos],
  );
  return Number(filas[0].n);
}

/** Tras un ingreso correcto, los fallos previos de esa cuenta dejan de contar. */
export async function limpiarFallos(llave: string): Promise<void> {
  await db().query("DELETE FROM intentos_ingreso WHERE tipo = 'cuenta' AND llave = ? AND exito = 0", [llave.slice(0, 200)]);
}

// ── Cuentas ─────────────────────────────────────────────────────────────

export type CuentaIngreso = {
  id: number;
  correo: string;
  nombre: string;
  clave_hash: string | null;
  clave_tipo: "scrypt" | "sha256_heredado" | null;
  debe_cambiar_clave: boolean;
  rol_plataforma: RolPlataforma | null;
  activo: boolean;
};

export async function cuentaPorCorreo(correo: string, c: Conexion = db(), bloquear = false): Promise<CuentaIngreso | null> {
  const [filas] = await c.query<mysql.RowDataPacket[]>(
    `SELECT id, correo, nombre, clave_hash, clave_tipo, debe_cambiar_clave, rol_plataforma, activo
       FROM usuarios WHERE correo = ? LIMIT 1${bloquear ? " FOR UPDATE" : ""}`,
    [correo.trim().toLowerCase()],
  );
  return filas[0] ? cuentaDeFila(filas[0]) : null;
}

export async function cuentaPorId(id: number, c: Conexion = db(), bloquear = false): Promise<CuentaIngreso | null> {
  const [filas] = await c.query<mysql.RowDataPacket[]>(
    `SELECT id, correo, nombre, clave_hash, clave_tipo, debe_cambiar_clave, rol_plataforma, activo
       FROM usuarios WHERE id = ? LIMIT 1${bloquear ? " FOR UPDATE" : ""}`,
    [id],
  );
  return filas[0] ? cuentaDeFila(filas[0]) : null;
}

function cuentaDeFila(f: mysql.RowDataPacket): CuentaIngreso {
  return {
    id: Number(f.id),
    correo: f.correo,
    nombre: f.nombre,
    clave_hash: f.clave_hash ?? null,
    clave_tipo: f.clave_tipo ?? null,
    debe_cambiar_clave: Boolean(f.debe_cambiar_clave),
    rol_plataforma: f.rol_plataforma ?? null,
    activo: Boolean(f.activo),
  };
}

export type EmpresaDeCuenta = { id: number; slug: string; nombre: string; rol: RolEmpresa };

/** Empresas activas a las que pertenece la persona, con su rol en cada una. */
export async function empresasDeCuenta(usuarioId: number): Promise<EmpresaDeCuenta[]> {
  const [filas] = await db().query<mysql.RowDataPacket[]>(
    `SELECT e.id, e.slug, e.nombre, m.rol
       FROM membresias m JOIN empresas e ON e.id = m.empresa_id
      WHERE m.usuario_id = ? AND e.activa = 1
      ORDER BY e.nombre`,
    [usuarioId],
  );
  return filas.map((f) => ({ id: Number(f.id), slug: f.slug, nombre: f.nombre, rol: f.rol }));
}

/** Empresas activas (para el selector de quien tiene rol de plataforma). */
export async function empresasActivas(): Promise<{ id: number; slug: string; nombre: string }[]> {
  const [filas] = await db().query<mysql.RowDataPacket[]>("SELECT id, slug, nombre FROM empresas WHERE activa = 1 ORDER BY prueba, nombre");
  return filas.map((f) => ({ id: Number(f.id), slug: f.slug, nombre: f.nombre }));
}

/** k•••@medisinu.com: lo justo para que la persona reconozca su correo sin publicarlo entero. */
export function enmascararCorreo(correo: string): string {
  const [local, dominio] = correo.split("@");
  if (!local || !dominio) return "•••";
  return `${local.charAt(0)}•••@${dominio}`;
}

// ── Sesiones ────────────────────────────────────────────────────────────

/** Duración de la sesión: una jornada de trabajo. */
export const DURACION_SESION_H = 8;

export async function crearSesionDb(s: {
  hash: string;
  usuarioId: number;
  empresaId: number | null;
  ip: string | null;
  agente: string | null;
}): Promise<void> {
  await db().query(
    `INSERT INTO sesiones (id, usuario_id, empresa_id, expira, ip, agente)
     VALUES (?, ?, ?, NOW() + INTERVAL ? HOUR, ?, ?)`,
    [s.hash, s.usuarioId, s.empresaId, DURACION_SESION_H, s.ip?.slice(0, 45) ?? null, s.agente?.slice(0, 255) ?? null],
  );
}

export type SesionFila = {
  id: string;
  usuario_id: number;
  correo: string;
  nombre: string;
  rol_plataforma: RolPlataforma | null;
  empresa_id: number | null;
  empresa_slug: string | null;
  /** Rol en la empresa activa; null si no hay empresa o ya no pertenece a ella. */
  rol: RolEmpresa | null;
  /** La empresa activa sigue activa (false si la desactivaron). */
  empresa_activa: boolean;
  /** Segundos desde epoch, calculados en la base para no mezclar relojes. */
  exp: number;
  /** Si la última actividad registrada tiene más de 5 minutos. */
  actualizar: boolean;
};

/**
 * Sesión vigente por el hash del token: no revocada, no vencida y de una
 * cuenta activa. El rol se resuelve aquí, en cada lectura, para que quitar
 * una membresía o desactivar una empresa corte el acceso de inmediato.
 */
export async function leerSesionDb(hash: string): Promise<SesionFila | null> {
  const [filas] = await db().query<mysql.RowDataPacket[]>(
    `SELECT s.id, s.usuario_id, u.correo, u.nombre, u.rol_plataforma, s.empresa_id,
            e.slug AS empresa_slug, COALESCE(e.activa, 0) AS empresa_activa, m.rol,
            UNIX_TIMESTAMP(s.expira) AS exp,
            s.ultima_actividad < NOW() - INTERVAL 5 MINUTE AS actualizar
       FROM sesiones s
       JOIN usuarios u ON u.id = s.usuario_id
       LEFT JOIN empresas e ON e.id = s.empresa_id
       LEFT JOIN membresias m ON m.usuario_id = s.usuario_id AND m.empresa_id = s.empresa_id
      WHERE s.id = ? AND s.revocada_en IS NULL AND s.expira > NOW() AND u.activo = 1
      LIMIT 1`,
    [hash],
  );
  const f = filas[0];
  if (!f) return null;
  return {
    id: f.id,
    usuario_id: Number(f.usuario_id),
    correo: f.correo,
    nombre: f.nombre,
    rol_plataforma: f.rol_plataforma ?? null,
    empresa_id: f.empresa_id === null ? null : Number(f.empresa_id),
    empresa_slug: f.empresa_slug ?? null,
    rol: f.rol ?? null,
    empresa_activa: Boolean(Number(f.empresa_activa)),
    exp: Number(f.exp),
    actualizar: Boolean(Number(f.actualizar)),
  };
}

export async function tocarSesion(hash: string): Promise<void> {
  await db().query("UPDATE sesiones SET ultima_actividad = NOW() WHERE id = ?", [hash]);
}

export async function fijarEmpresaSesion(hash: string, empresaId: number): Promise<void> {
  await db().query("UPDATE sesiones SET empresa_id = ? WHERE id = ? AND revocada_en IS NULL", [empresaId, hash]);
}

export async function revocarSesionDb(hash: string): Promise<void> {
  await db().query("UPDATE sesiones SET revocada_en = NOW() WHERE id = ? AND revocada_en IS NULL", [hash]);
}

/** Revoca todas las sesiones abiertas de una persona, salvo (opcional) la actual. */
export async function revocarSesionesDe(usuarioId: number, excepto?: string | null, c: Conexion = db()): Promise<number> {
  const [r] = await c.query<mysql.ResultSetHeader>(
    `UPDATE sesiones SET revocada_en = NOW()
      WHERE usuario_id = ? AND revocada_en IS NULL AND expira > NOW()${excepto ? " AND id <> ?" : ""}`,
    excepto ? [usuarioId, excepto] : [usuarioId],
  );
  return r.affectedRows;
}

export async function sesionesAbiertas(usuarioId: number): Promise<number> {
  const [filas] = await db().query<mysql.RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM sesiones WHERE usuario_id = ? AND revocada_en IS NULL AND expira > NOW()",
    [usuarioId],
  );
  return Number(filas[0].n);
}

// ── Shiny ───────────────────────────────────────────────────────────────

/** Cuentas de Shiny ya migradas, de entre las dadas: (esquema, usuario) → usuario central. */
export async function migradas(pares: { esquema: string; usuario: string }[]): Promise<{ esquema: string; usuario: string; usuario_id: number; correo: string }[]> {
  if (!pares.length) return [];
  const [filas] = await db().query<mysql.RowDataPacket[]>(
    `SELECT o.esquema, o.usuario_shiny AS usuario, o.usuario_id, u.correo
       FROM origen_shiny o JOIN usuarios u ON u.id = o.usuario_id
      WHERE (o.esquema, o.usuario_shiny) IN (?)`,
    [pares.map((p) => [p.esquema, p.usuario])],
  );
  return filas.map((f) => ({ esquema: f.esquema, usuario: f.usuario, usuario_id: Number(f.usuario_id), correo: f.correo }));
}

/** Usuarios de Shiny ya migrados de un esquema (para listar los pendientes). */
export async function migradosDeEsquema(esquema: string): Promise<Set<string>> {
  const [filas] = await db().query<mysql.RowDataPacket[]>("SELECT usuario_shiny FROM origen_shiny WHERE esquema = ?", [esquema]);
  return new Set(filas.map((f) => String(f.usuario_shiny)));
}
