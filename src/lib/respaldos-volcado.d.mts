/**
 * Tipos de respaldos-volcado.mjs para TypeScript. El módulo es JavaScript para
 * que también lo cargue el script nocturno con `node` a secas (ver su cabecera).
 */
import type { Readable } from "node:stream";
import type { Connection } from "mysql2/promise";

export const ESQUEMA_VALIDO: RegExp;
export const ARCHIVO_PROPIO: RegExp;

export function abrirConexionCapulmon(env?: NodeJS.ProcessEnv): Promise<Connection>;
export function sello(fecha?: Date): string;
export function nombreArchivo(slug: string, esquema: string, fecha?: Date): string;

export type ResumenVolcado = {
  /** Tamaño comprimido. */
  bytes: number;
  /** Tablas y vistas copiadas. */
  tablas: number;
  filas: number;
  /** Filas por tabla; null en las vistas. */
  porTabla: Record<string, number | null>;
};

export function volcarEsquema(conexion: Connection, esquema: string): { flujo: Readable; resultado: Promise<ResumenVolcado> };

export type RegistroRespaldo = {
  empresaId: number | null;
  esquema: string;
  origen: "automatico" | "descarga";
  duracionMs: number;
  estado: "ok" | "error";
  bytes?: number | null;
  tablas?: number | null;
  filas?: number | null;
  archivo?: string | null;
  error?: string | null;
  actor?: string | null;
};

export function registrarRespaldo(c: Pick<Connection, "query">, r: RegistroRespaldo): Promise<number>;
