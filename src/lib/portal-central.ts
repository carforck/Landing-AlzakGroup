import "server-only";
import mysql from "mysql2/promise";

/**
 * Base central del portal: empresas, personas, membresías y auditoría.
 *
 * Es una base propia de ALZAK, separada de las de los clientes. El panel
 * /admin escribe aquí y en ningún otro sitio. En desarrollo es el MySQL local
 * de podman; en producción, el esquema que se apruebe (ver db/portal/).
 *
 * Toda escritura pasa por `conAuditoria`: el cambio y su registro en
 * `auditoria` van en la misma transacción, así que no puede quedar un cambio
 * sin rastro ni un rastro de un cambio que no ocurrió.
 */

const REQUERIDAS = ["PORTAL_DB_HOST", "PORTAL_DB_USER", "PORTAL_DB_PASSWORD", "PORTAL_DB_NAME"] as const;

export function faltaConfiguracionCentral(): string[] {
  return REQUERIDAS.filter((k) => !process.env[k]);
}

let _pool: mysql.Pool | null = null;

function pool(): mysql.Pool {
  const faltan = faltaConfiguracionCentral();
  if (faltan.length) throw new Error(`Faltan variables de entorno: ${faltan.join(", ")}`);
  _pool ??= mysql.createPool({
    host: process.env.PORTAL_DB_HOST,
    port: Number(process.env.PORTAL_DB_PORT || 3306),
    user: process.env.PORTAL_DB_USER,
    password: process.env.PORTAL_DB_PASSWORD,
    database: process.env.PORTAL_DB_NAME,
    connectionLimit: 4,
    dateStrings: true,
    charset: "utf8mb4",
  });
  return _pool;
}

/**
 * El mismo pool, para los módulos de ingreso (sesiones, tokens, intentos,
 * correos). Viven aparte para no engordar este archivo, pero deben compartir
 * conexiones: un segundo pool duplicaría el límite de conexiones abiertas.
 */
export function poolCentral(): mysql.Pool {
  return pool();
}

// ── Tipos ───────────────────────────────────────────────────────────────

import type { RolEmpresa, RolPlataforma } from "./portal-roles";
export { ETIQUETA_ROL_EMPRESA, ETIQUETA_ROL_PLATAFORMA, ROLES_EMPRESA, ROLES_PLATAFORMA } from "./portal-roles";
export type { RolEmpresa, RolPlataforma } from "./portal-roles";

export type EmpresaFila = {
  id: number;
  slug: string;
  nombre: string;
  esquema: string;
  columna_usuario: "usuario" | "username";
  usuarios_con_ficha: boolean;
  geografia: boolean;
  edad_min: number;
  escritura: boolean;
  prueba: boolean;
  activa: boolean;
  color_primario: string;
  color_profundo: string;
  color_acento: string;
  color_suave: string;
  creado_en: string;
  actualizado_en: string;
  /** Sólo en el listado. */
  usuarios?: number;
};

export type UsuarioFila = {
  id: number;
  correo: string;
  nombre: string;
  rol_plataforma: RolPlataforma | null;
  activo: boolean;
  debe_cambiar_clave: boolean;
  tiene_clave: boolean;
  ultimo_ingreso: string | null;
  creado_en: string;
  actualizado_en: string;
};

export type MembresiaFila = {
  usuario_id: number;
  empresa_id: number;
  empresa_nombre: string;
  empresa_slug: string;
  rol: RolEmpresa;
  creado_en: string;
};

export type UsuarioListado = UsuarioFila & {
  /** "Nombre empresa:rol" separados por "|", o null. */
  membresias: { empresa: string; rol: RolEmpresa }[];
};

export type EventoAuditoria = {
  id: number;
  fecha: string;
  actor: string;
  accion: string;
  objeto_tipo: "empresa" | "usuario" | "membresia";
  objeto_id: number | null;
  resumen: string;
  detalle: unknown;
};

const BOOL_EMPRESA = ["usuarios_con_ficha", "geografia", "escritura", "prueba", "activa"] as const;

function empresaDeFila(f: mysql.RowDataPacket): EmpresaFila {
  const e = { ...f } as EmpresaFila;
  for (const k of BOOL_EMPRESA) (e as Record<string, unknown>)[k] = Boolean(f[k]);
  if (f.usuarios !== undefined) e.usuarios = Number(f.usuarios);
  return e;
}

function usuarioDeFila(f: mysql.RowDataPacket): UsuarioFila {
  return {
    id: f.id,
    correo: f.correo,
    nombre: f.nombre,
    rol_plataforma: f.rol_plataforma ?? null,
    activo: Boolean(f.activo),
    debe_cambiar_clave: Boolean(f.debe_cambiar_clave),
    tiene_clave: Boolean(f.tiene_clave),
    ultimo_ingreso: f.ultimo_ingreso ?? null,
    creado_en: f.creado_en,
    actualizado_en: f.actualizado_en,
  };
}

// ── Lecturas ────────────────────────────────────────────────────────────

export async function listarEmpresas(): Promise<EmpresaFila[]> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT e.*, (SELECT COUNT(*) FROM membresias m WHERE m.empresa_id = e.id) AS usuarios
       FROM empresas e
      ORDER BY e.prueba, e.activa DESC, e.nombre`,
  );
  return filas.map(empresaDeFila);
}

export async function obtenerEmpresa(id: number): Promise<EmpresaFila | null> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>("SELECT * FROM empresas WHERE id = ?", [id]);
  return filas[0] ? empresaDeFila(filas[0]) : null;
}

const COLUMNAS_USUARIO =
  "u.id, u.correo, u.nombre, u.rol_plataforma, u.activo, u.debe_cambiar_clave, u.clave_hash IS NOT NULL AS tiene_clave, u.ultimo_ingreso, u.creado_en, u.actualizado_en";

export async function listarUsuarios(filtro: { empresaId?: number; q?: string }): Promise<UsuarioListado[]> {
  const donde: string[] = [];
  const valores: unknown[] = [];
  if (filtro.empresaId) {
    donde.push("EXISTS (SELECT 1 FROM membresias mx WHERE mx.usuario_id = u.id AND mx.empresa_id = ?)");
    valores.push(filtro.empresaId);
  }
  if (filtro.q) {
    donde.push("(u.correo LIKE ? OR u.nombre LIKE ?)");
    const like = `%${filtro.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    valores.push(like, like);
  }
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT ${COLUMNAS_USUARIO}
       FROM usuarios u
      ${donde.length ? `WHERE ${donde.join(" AND ")}` : ""}
      ORDER BY u.activo DESC, u.nombre
      LIMIT 500`,
    valores,
  );
  if (!filas.length) return [];

  const [mem] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT m.usuario_id, e.nombre AS empresa, m.rol
       FROM membresias m JOIN empresas e ON e.id = m.empresa_id
      WHERE m.usuario_id IN (?)
      ORDER BY e.nombre`,
    [filas.map((f) => f.id)],
  );
  return filas.map((f) => ({
    ...usuarioDeFila(f),
    membresias: mem.filter((m) => m.usuario_id === f.id).map((m) => ({ empresa: m.empresa, rol: m.rol })),
  }));
}

export async function obtenerUsuario(id: number): Promise<UsuarioFila | null> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(`SELECT ${COLUMNAS_USUARIO} FROM usuarios u WHERE u.id = ?`, [id]);
  return filas[0] ? usuarioDeFila(filas[0]) : null;
}

export async function membresiasDe(usuarioId: number): Promise<MembresiaFila[]> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT m.usuario_id, m.empresa_id, e.nombre AS empresa_nombre, e.slug AS empresa_slug, m.rol, m.creado_en
       FROM membresias m JOIN empresas e ON e.id = m.empresa_id
      WHERE m.usuario_id = ?
      ORDER BY e.nombre`,
    [usuarioId],
  );
  return filas as MembresiaFila[];
}

export async function listarAuditoria(filtro: { tipo?: string; objetoId?: number; limite?: number }): Promise<EventoAuditoria[]> {
  const donde: string[] = [];
  const valores: unknown[] = [];
  if (filtro.tipo) {
    donde.push("objeto_tipo = ?");
    valores.push(filtro.tipo);
  }
  if (filtro.objetoId) {
    donde.push("objeto_id = ?");
    valores.push(filtro.objetoId);
  }
  valores.push(filtro.limite ?? 200);
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT * FROM auditoria ${donde.length ? `WHERE ${donde.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ?`,
    valores,
  );
  return filas as EventoAuditoria[];
}

/** Para el historial de un usuario: lo suyo y lo de sus membresías. */
export async function auditoriaDeUsuario(id: number): Promise<EventoAuditoria[]> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT * FROM auditoria
      WHERE (objeto_tipo = 'usuario' AND objeto_id = ?)
         OR (objeto_tipo = 'membresia' AND JSON_EXTRACT(detalle, '$.usuario_id') = ?)
      ORDER BY id DESC LIMIT 50`,
    [id, id],
  );
  return filas as EventoAuditoria[];
}

// ── Escrituras ──────────────────────────────────────────────────────────

export type Evento = {
  actor: string;
  accion: string;
  objeto_tipo: EventoAuditoria["objeto_tipo"];
  objeto_id: number | null;
  resumen: string;
  detalle?: Record<string, unknown>;
};

/**
 * Ejecuta un cambio y lo deja en la auditoría en la misma transacción. El
 * callback devuelve el evento (puede necesitar el id recién creado).
 */
export async function conAuditoria<T>(
  cambio: (c: mysql.PoolConnection) => Promise<{ resultado: T; evento: Evento }>,
): Promise<T> {
  const c = await pool().getConnection();
  try {
    await c.beginTransaction();
    const { resultado, evento } = await cambio(c);
    await insertarAuditoria(c, evento);
    await c.commit();
    return resultado;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Inserta un evento en la auditoría. Dentro de `conAuditoria` sirve para
 * dejar un segundo evento en la misma transacción (por ejemplo, la marca
 * "revisar: era sa en Shiny" junto a la migración); sin conexión, registra un
 * hecho que no cambia nada (un ingreso, un intento fallido).
 */
export async function insertarAuditoria(c: mysql.PoolConnection | mysql.Pool, evento: Evento): Promise<void> {
  await c.query(
    "INSERT INTO auditoria (actor, accion, objeto_tipo, objeto_id, resumen, detalle) VALUES (?, ?, ?, ?, ?, ?)",
    [
      evento.actor.slice(0, 190),
      evento.accion,
      evento.objeto_tipo,
      evento.objeto_id,
      evento.resumen.slice(0, 255),
      evento.detalle ? JSON.stringify(evento.detalle) : null,
    ],
  );
}

export async function registrarEvento(evento: Evento): Promise<void> {
  await insertarAuditoria(pool(), evento);
}

/** Error de MySQL por clave única repetida. */
export function esDuplicado(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "ER_DUP_ENTRY";
}

// ── Resúmenes para Inicio y la ficha de empresa ─────────────────────────

export type ResumenGestion = {
  empresasActivas: number;
  usuariosActivos: number;
  /** Activos sin ninguna empresa ni rol de ALZAK: al ingresar no verían nada. */
  sinEmpresa: { id: number; nombre: string; correo: string }[];
  /** Activos que aún no han cambiado la clave temporal. */
  clavesTemporales: number;
  /** Empresas activas (no de prueba) sin ninguna persona asignada. */
  empresasSinUsuarios: { id: number; nombre: string }[];
};

export async function resumenGestion(): Promise<ResumenGestion> {
  const p = pool();
  const [[conteos], [sinEmpresa], [vacias]] = await Promise.all([
    p.query<mysql.RowDataPacket[]>(
      `SELECT (SELECT COUNT(*) FROM empresas WHERE activa = 1 AND prueba = 0) AS empresas,
              (SELECT COUNT(*) FROM usuarios WHERE activo = 1) AS usuarios,
              (SELECT COUNT(*) FROM usuarios WHERE activo = 1 AND debe_cambiar_clave = 1) AS temporales`,
    ),
    p.query<mysql.RowDataPacket[]>(
      `SELECT u.id, u.nombre, u.correo FROM usuarios u
        WHERE u.activo = 1 AND u.rol_plataforma IS NULL
          AND NOT EXISTS (SELECT 1 FROM membresias m WHERE m.usuario_id = u.id)
        ORDER BY u.nombre LIMIT 20`,
    ),
    p.query<mysql.RowDataPacket[]>(
      `SELECT e.id, e.nombre FROM empresas e
        WHERE e.activa = 1 AND e.prueba = 0
          AND NOT EXISTS (SELECT 1 FROM membresias m WHERE m.empresa_id = e.id)
        ORDER BY e.nombre`,
    ),
  ]);
  return {
    empresasActivas: Number(conteos[0].empresas),
    usuariosActivos: Number(conteos[0].usuarios),
    clavesTemporales: Number(conteos[0].temporales),
    sinEmpresa: sinEmpresa as ResumenGestion["sinEmpresa"],
    empresasSinUsuarios: vacias as ResumenGestion["empresasSinUsuarios"],
  };
}

export type MiembroEmpresa = UsuarioFila & { rol: RolEmpresa };

export async function usuariosDeEmpresa(empresaId: number): Promise<MiembroEmpresa[]> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT ${COLUMNAS_USUARIO}, m.rol
       FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.empresa_id = ?
      ORDER BY u.activo DESC, FIELD(m.rol, 'admin', 'supervisor', 'encuestador'), u.nombre`,
    [empresaId],
  );
  return filas.map((f) => ({ ...usuarioDeFila(f), rol: f.rol as RolEmpresa }));
}

// ── Gestión desde el portal de cada empresa ─────────────────────────────

/**
 * La empresa del portal (src/tenants/config.ts) y su fila central comparten
 * el slug. Se busca por slug porque es lo único que trae la sesión.
 */
export async function obtenerEmpresaPorSlug(slug: string): Promise<EmpresaFila | null> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>("SELECT * FROM empresas WHERE slug = ?", [slug]);
  return filas[0] ? empresaDeFila(filas[0]) : null;
}

/**
 * Miembro visto desde el portal de su empresa. `gestionable` dice si el
 * administrador de la empresa puede tocar su ficha global (nombre y clave):
 * sólo cuando la persona pertenece únicamente a esta empresa y no es personal
 * de ALZAK. Si no, cambiarle la clave afectaría su acceso a otras empresas,
 * y eso le toca a ALZAK. No se expone a qué otras empresas pertenece.
 */
export type MiembroPortal = MiembroEmpresa & { gestionable: boolean };

const GESTIONABLE =
  "(u.rol_plataforma IS NULL AND NOT EXISTS (SELECT 1 FROM membresias mo WHERE mo.usuario_id = u.id AND mo.empresa_id <> m.empresa_id)) AS gestionable";

function miembroPortalDeFila(f: mysql.RowDataPacket): MiembroPortal {
  return { ...usuarioDeFila(f), rol: f.rol as RolEmpresa, gestionable: Boolean(f.gestionable) };
}

export async function miembrosParaPortal(empresaId: number): Promise<MiembroPortal[]> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT ${COLUMNAS_USUARIO}, m.rol, ${GESTIONABLE}
       FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.empresa_id = ?
      ORDER BY u.activo DESC, FIELD(m.rol, 'admin', 'supervisor', 'encuestador'), u.nombre`,
    [empresaId],
  );
  return filas.map(miembroPortalDeFila);
}

/** Un miembro concreto, o null si esa persona no pertenece a la empresa. */
export async function miembroParaPortal(empresaId: number, usuarioId: number): Promise<MiembroPortal | null> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT ${COLUMNAS_USUARIO}, m.rol, ${GESTIONABLE}
       FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.empresa_id = ? AND m.usuario_id = ?`,
    [empresaId, usuarioId],
  );
  return filas[0] ? miembroPortalDeFila(filas[0]) : null;
}

// ── Perfil propio (/portal/<slug>/perfil) ──────────────────────────────

/**
 * Cuenta central de quien tiene la sesión, sólo si es miembro de esa empresa,
 * la cuenta está activa y la empresa también. Trae el hash de la clave porque
 * el cambio de contraseña debe verificar la actual: nunca se manda al cliente.
 *
 * Se busca por correo (en minúsculas) porque es lo que hoy trae la sesión en
 * `usuario`. Con el login viejo de Shiny el usuario no es un correo y no se
 * encuentra nada, que es lo correcto: esa cuenta aún no vive aquí.
 */
export type CuentaPropia = {
  id: number;
  correo: string;
  nombre: string;
  rol: RolEmpresa;
  empresaId: number;
  empresaNombre: string;
  claveHash: string | null;
  claveTipo: "scrypt" | "sha256_heredado" | null;
  debeCambiarClave: boolean;
};

export async function cuentaPropia(
  slug: string,
  correo: string,
  c?: mysql.PoolConnection,
  bloquear = false,
): Promise<CuentaPropia | null> {
  const [filas] = await (c ?? pool()).query<mysql.RowDataPacket[]>(
    `SELECT u.id, u.correo, u.nombre, u.clave_hash, u.clave_tipo, u.debe_cambiar_clave, m.rol,
            e.id AS empresa_id, e.nombre AS empresa_nombre
       FROM usuarios u
       JOIN membresias m ON m.usuario_id = u.id
       JOIN empresas e ON e.id = m.empresa_id
      WHERE u.correo = ? AND e.slug = ? AND u.activo = 1 AND e.activa = 1
      LIMIT 1${bloquear ? " FOR UPDATE" : ""}`,
    [correo.trim().toLowerCase(), slug],
  );
  const f = filas[0];
  if (!f) return null;
  return {
    id: Number(f.id),
    correo: f.correo,
    nombre: f.nombre,
    rol: f.rol as RolEmpresa,
    empresaId: Number(f.empresa_id),
    empresaNombre: f.empresa_nombre,
    claveHash: f.clave_hash ?? null,
    claveTipo: f.clave_tipo ?? null,
    debeCambiarClave: Boolean(f.debe_cambiar_clave),
  };
}

// ── Respaldos (/admin/respaldos) ────────────────────────────────────────

/**
 * Una copia registrada en `respaldos` (db/portal/003_respaldos.sql). Las
 * horas y la antigüedad se calculan en la base, con su propio reloj, para no
 * mezclar la zona del servidor de base con la de Node.
 */
export type RespaldoFila = {
  id: number;
  empresa_id: number | null;
  empresa_nombre: string | null;
  esquema: string;
  origen: "automatico" | "descarga";
  inicio: string;
  fin: string | null;
  estado: "ok" | "error";
  bytes: number | null;
  tablas: number | null;
  filas: number | null;
  archivo: string | null;
  error: string | null;
  actor: string | null;
  duracion_ms: number | null;
  /** Horas desde que terminó (o empezó, si no terminó). */
  horas: number;
};

/*
 * Las horas se guardan con el reloj del servidor de base (NOW), que en el
 * MySQL local corre en UTC, y se entregan en hora de Colombia (UTC-5, sin
 * horario de verano) porque así se muestran en el panel.
 */
const COLUMNAS_RESPALDO = `r.id, r.empresa_id, e.nombre AS empresa_nombre, r.esquema, r.origen,
       CONVERT_TZ(r.inicio, @@session.time_zone, '-05:00') AS inicio,
       CONVERT_TZ(r.fin, @@session.time_zone, '-05:00') AS fin, r.estado,
       r.bytes, r.tablas, r.filas, r.archivo, r.error, r.actor,
       TIMESTAMPDIFF(MICROSECOND, r.inicio, r.fin) DIV 1000 AS duracion_ms,
       TIMESTAMPDIFF(HOUR, COALESCE(r.fin, r.inicio), NOW()) AS horas`;

function respaldoDeFila(f: mysql.RowDataPacket): RespaldoFila {
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    ...(f as RespaldoFila),
    bytes: n(f.bytes),
    tablas: n(f.tablas),
    filas: n(f.filas),
    duracion_ms: n(f.duracion_ms),
    horas: Number(f.horas),
  };
}

export async function respaldosRecientes(limite = 30): Promise<RespaldoFila[]> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT ${COLUMNAS_RESPALDO}
       FROM respaldos r LEFT JOIN empresas e ON e.id = r.empresa_id
      ORDER BY r.id DESC LIMIT ?`,
    [limite],
  );
  return filas.map(respaldoDeFila);
}

/** La copia más reciente de cada empresa por origen (automática y descarga). */
export async function ultimosRespaldos(): Promise<RespaldoFila[]> {
  const [filas] = await pool().query<mysql.RowDataPacket[]>(
    `SELECT ${COLUMNAS_RESPALDO}
       FROM respaldos r
       JOIN (SELECT MAX(id) AS id FROM respaldos WHERE empresa_id IS NOT NULL GROUP BY empresa_id, origen) u ON u.id = r.id
       LEFT JOIN empresas e ON e.id = r.empresa_id`,
  );
  return filas.map(respaldoDeFila);
}
