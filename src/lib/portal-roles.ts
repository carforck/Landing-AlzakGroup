/**
 * Roles de la base central. Módulo aparte, sin `server-only`, porque los
 * formularios del panel (componentes de cliente) necesitan las listas y las
 * etiquetas para pintar los selectores.
 */

export const ROLES_EMPRESA = ["admin", "supervisor", "encuestador"] as const;
export type RolEmpresa = (typeof ROLES_EMPRESA)[number];

export const ROLES_PLATAFORMA = ["superadmin", "soporte"] as const;
export type RolPlataforma = (typeof ROLES_PLATAFORMA)[number];

export const ETIQUETA_ROL_EMPRESA: Record<RolEmpresa, string> = {
  admin: "Administrador",
  supervisor: "Supervisor",
  encuestador: "Encuestador",
};

export const ETIQUETA_ROL_PLATAFORMA: Record<RolPlataforma, string> = {
  superadmin: "Superadministrador ALZAK",
  soporte: "Soporte ALZAK (solo lectura)",
};
