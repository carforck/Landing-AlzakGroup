import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AsignarMembresia,
  FormConfirmar,
  QuitarMembresia,
  RestablecerClave,
  RolMembresia,
} from "../../../../src/components/admin/AccionesUsuario";
import { SinConexion } from "../../../../src/components/admin/Avisos";
import { FormUsuario } from "../../../../src/components/admin/FormUsuario";
import { fechaHora, HistorialCambios } from "../../../../src/components/admin/HistorialCambios";
import { pastillaActiva, pastillaInactiva, tarjeta } from "../../../../src/components/admin/estilos";
import { cambiarEstadoUsuario } from "../../../../src/lib/admin-acciones";
import {
  auditoriaDeUsuario,
  faltaConfiguracionCentral,
  listarEmpresas,
  membresiasDe,
  obtenerUsuario,
} from "../../../../src/lib/portal-central";

export const metadata: Metadata = {
  title: "Usuario · Administración",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function UsuarioPage({ params }: { params: Promise<{ id: string }> }) {
  const faltan = faltaConfiguracionCentral();
  if (faltan.length) return <SinConexion faltan={faltan} />;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [usuario, membresias, empresas, historial] = await Promise.all([
    obtenerUsuario(id),
    membresiasDe(id),
    listarEmpresas(),
    auditoriaDeUsuario(id),
  ]);
  if (!usuario) notFound();

  const asignadas = new Set(membresias.map((m) => m.empresa_id));
  const disponibles = empresas.filter((e) => e.activa && !asignadas.has(e.id)).map((e) => ({ id: e.id, nombre: e.nombre, activa: e.activa }));

  return (
    <div className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="display">{usuario.nombre}</h1>
          <span className={usuario.activo ? pastillaActiva : pastillaInactiva}>{usuario.activo ? "Activo" : "Inactivo"}</span>
        </div>
        <p className="mt-2 text-sm text-ink-soft">
          {usuario.correo} · último ingreso: {usuario.ultimo_ingreso ? fechaHora(usuario.ultimo_ingreso) : "nunca"}
          {!usuario.tiene_clave ? " · invitación pendiente" : usuario.debe_cambiar_clave ? " · con clave temporal" : ""}
        </p>

        <section className={`${tarjeta} mt-6 p-5 sm:p-6`}>
          <h2 className="text-[15px] font-semibold text-heading">Empresas a las que tiene acceso</h2>
          <p className="mt-1 text-sm text-ink-soft">
            El rol se aplica por empresa: puede ser supervisor en una y encuestador en otra. Los cambios se guardan al
            elegir.
          </p>
          {membresias.length ? (
            <ul className="mt-5 divide-y divide-hairline">
              {membresias.map((m) => (
                <li key={m.empresa_id} className="flex flex-wrap items-center gap-3 py-3">
                  <Link href={`/admin/empresas/${m.empresa_id}`} className="flex-1 font-medium text-heading">
                    <span className="link-underline">{m.empresa_nombre}</span>
                  </Link>
                  <RolMembresia usuarioId={usuario.id} empresaId={m.empresa_id} rol={m.rol} />
                  <QuitarMembresia usuarioId={usuario.id} empresaId={m.empresa_id} empresa={m.empresa_nombre} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 text-sm text-riesgo-alto">
              {usuario.rol_plataforma ? "Sin empresas propias: entra por su rol de ALZAK." : "Sin empresa asignada: no podrá ver nada al ingresar."}
            </p>
          )}
          <div className="mt-5 border-t border-hairline pt-5">
            <p className="mb-3 text-sm font-medium text-heading">Dar acceso a otra empresa</p>
            <AsignarMembresia usuarioId={usuario.id} empresas={disponibles} />
          </div>
        </section>

        <section className="mt-6">
          <h2 className="mb-3 text-[15px] font-semibold text-heading">Datos</h2>
          <FormUsuario usuario={usuario} />
        </section>

        <section className={`${tarjeta} mt-6 p-5 sm:p-6`}>
          <h2 className="text-[15px] font-semibold text-heading">Acceso</h2>
          <div className="mt-5 flex flex-wrap items-start gap-3">
            <RestablecerClave id={usuario.id} tieneClave={usuario.tiene_clave} />
            <FormConfirmar
              accion={cambiarEstadoUsuario}
              campos={{ id: usuario.id, activo: usuario.activo ? "0" : "1" }}
              texto={usuario.activo ? "Desactivar usuario" : "Reactivar usuario"}
              pregunta={usuario.activo ? `${usuario.nombre} no podrá ingresar mientras esté inactivo. ¿Desactivar?` : `¿Reactivar a ${usuario.nombre}?`}
              peligro={usuario.activo}
            />
          </div>
        </section>

        <section className={`${tarjeta} mt-6 p-5 sm:p-6`}>
          <h2 className="text-[15px] font-semibold text-heading">Historial de cambios</h2>
          <HistorialCambios eventos={historial} />
        </section>
      </div>
    </div>
  );
}
