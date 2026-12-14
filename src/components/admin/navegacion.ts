import {
  Building2,
  DatabaseBackup,
  FileBarChart,
  FileText,
  Activity,
  Home,
  Settings,
  ShieldCheck,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * Mapa del panel. Lo leen la barra lateral, la barra de herramientas (para la
 * ruta) y la paleta ⌘K, así que una sección nueva se agrega en un solo sitio.
 *
 * El orden responde a para qué existe hoy el panel: gestionar quién entra a
 * qué empresa. Por eso Gestión va arriba y el seguimiento de datos después.
 */
export type Seccion = {
  titulo: string;
  href?: string;
  icono: LucideIcon;
  /** Palabras extra para la búsqueda de la paleta. */
  claves?: string;
};

export type Grupo = { titulo: string; secciones: Seccion[]; atenuado?: boolean };

export const GRUPOS: Grupo[] = [
  {
    titulo: "Gestión",
    secciones: [
      { titulo: "Inicio", href: "/admin", icono: Home, claves: "resumen pendientes atención tablero" },
      { titulo: "Empresas", href: "/admin/empresas", icono: Building2, claves: "clientes instituciones eps ips marca" },
      { titulo: "Usuarios", href: "/admin/usuarios", icono: Users, claves: "personas accesos roles claves" },
      { titulo: "Auditoría", href: "/admin/auditoria", icono: ShieldCheck, claves: "historial cambios registro" },
      {
        titulo: "Respaldos",
        href: "/admin/respaldos",
        icono: DatabaseBackup,
        claves: "copias seguridad backup descargar restaurar base datos sql volcado",
      },
    ],
  },
  {
    titulo: "Seguimiento",
    secciones: [
      { titulo: "Centros", href: "/admin/centros", icono: Activity, claves: "instituciones estado" },
      { titulo: "Evolución", href: "/admin/evolucion", icono: TrendingUp, claves: "meses serie tamizajes" },
      { titulo: "Registros", href: "/admin/registros", icono: FileText, claves: "riesgo alto pacientes" },
    ],
  },
  {
    titulo: "Próximamente",
    atenuado: true,
    secciones: [
      { titulo: "Reportes", icono: FileBarChart },
      { titulo: "Configuración", icono: Settings },
    ],
  },
];

/** La sección a la que pertenece una ruta, con su grupo. */
export function seccionDe(pathname: string): { grupo: Grupo; seccion: Seccion } | null {
  let mejor: { grupo: Grupo; seccion: Seccion } | null = null;
  for (const grupo of GRUPOS) {
    for (const seccion of grupo.secciones) {
      if (!seccion.href) continue;
      const coincide = pathname === seccion.href || (seccion.href !== "/admin" && pathname.startsWith(`${seccion.href}/`));
      if (coincide && (!mejor || seccion.href.length > (mejor.seccion.href?.length ?? 0))) mejor = { grupo, seccion };
    }
  }
  return mejor;
}

/** Nombre de la subpágina, para la ruta de la barra de herramientas. */
export function subpaginaDe(pathname: string): string | null {
  if (/\/nueva$/.test(pathname)) return "Nueva";
  if (/\/nuevo$/.test(pathname)) return "Nuevo";
  if (/\/pendientes$/.test(pathname)) return "Pendientes de migrar";
  if (/^\/admin\/(empresas|usuarios)\/\d+$/.test(pathname)) return "Ficha";
  return null;
}
