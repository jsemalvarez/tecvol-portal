"use client";

import { useCallback, useEffect, useState } from "react";
import { useSesionDe } from "@/components/ingreso/useSesionDe";
import { obtenerPanel } from "@/lib/datos/repositorios";
import type { LimitesAvisos } from "@/lib/dominio/avisos";
import type { DatosTaller, DatosTallerGuardados } from "@/lib/dominio/datos-taller";
import { estadoDeEtapas, etapasConEstado, type EstadoReparacion } from "@/lib/dominio/estados";
import { facturacionParaGuardar } from "@/lib/dominio/facturacion";
import type { Informe, InformeGuardado } from "@/lib/dominio/informe";
import type { Celdas, Posiciones, ProtocoloGuardado } from "@/lib/dominio/protocolo";
import { esPersonal } from "@/lib/dominio/roles";
import { conCambioDeT } from "@/lib/dominio/trafo";
import {
  conBaja,
  conTransformador,
  type ArchivoOrden,
  type CuentaCliente,
  type CuentaComercial,
  type CuentaPersonal,
  type DatosEmpresa,
  type DatosOrden,
  type DatosTransformador,
  type Empresa,
  type EquipoTaller,
  type Registro,
  type RolPersonal,
  type Sesion,
  type Taller,
  type Transformador,
} from "@/lib/dominio/tipos";

/** La sesión de quien usa el panel: siempre alguien del personal, con su rol. */
export type SesionPersonal = Sesion & { rol: RolPersonal };

export type EstadoPanel =
  | { fase: "verificando" }
  | { fase: "cargando"; sesion: SesionPersonal }
  | { fase: "error"; sesion: SesionPersonal }
  | { fase: "listo"; sesion: SesionPersonal; taller: Taller };

/** Estado y etapas de un equipo antes de un cambio, para poder deshacerlo. */
export type EstadoAnterior = Pick<EquipoTaller, "codigo" | "estado" | "etapas">;

export interface AccionesPanel {
  guardarAvisos(limites: LimitesAvisos): Promise<void>;
  cambiarEstado(equipo: EquipoTaller, estado: EstadoReparacion, fecha: Date): Promise<EstadoAnterior>;
  /** Corrige las fechas de las etapas sin cambiar el estado. */
  corregirFechas(equipo: EquipoTaller, etapas: Partial<Record<EstadoReparacion, Date>>): Promise<EstadoAnterior>;
  /** Guarda las fechas cargadas en un paso de la O.T.: el estado pasa a ser la última etapa con fecha. */
  guardarEtapas(equipo: EquipoTaller, etapas: Partial<Record<EstadoReparacion, Date>>): Promise<EstadoAnterior>;
  restaurar(anterior: EstadoAnterior): Promise<void>;
  /** Una orden de trabajo nueva, todavía sin transformador (ver `PanelRepositorio.crearOrden`). */
  crearOrden(datos: DatosOrden, empresa: string, ingreso: Date): Promise<EquipoTaller>;
  corregirOrdenSinTrafo(codigo: string, empresa: string, ingreso: Date): Promise<void>;
  /** Le asigna a la orden un transformador que ya pasó por el taller o uno nuevo (ver `PanelRepositorio.asignarTrafo`). */
  asignarTrafo(orden: EquipoTaller, trafo: string | { empresa: string; datos: DatosTransformador }): Promise<EquipoTaller>;
  /** Un transformador sin O.T. (ver `PanelRepositorio.crearTransformador`). */
  crearTransformador(empresa: string, datos: DatosTransformador): Promise<Transformador>;
  editar(codigo: string, datos: DatosOrden): Promise<void>;
  editarTransformador(id: string, datos: DatosTransformador): Promise<void>;
  obtenerInforme(codigo: string): Promise<InformeGuardado | null>;
  /** Guarda el informe a nombre de quien tiene la sesión abierta. */
  guardarInforme(codigo: string, informe: Informe): Promise<void>;
  obtenerDatosTaller(codigo: string): Promise<DatosTallerGuardados | null>;
  /** Guarda los datos del taller a nombre de quien tiene la sesión abierta. */
  guardarDatosTaller(codigo: string, datos: DatosTaller): Promise<void>;
  obtenerProtocolo(codigo: string): Promise<ProtocoloGuardado | null>;
  /** Guarda el protocolo de ensayo a nombre de quien tiene la sesión abierta. */
  guardarProtocolo(codigo: string, celdas: Celdas, posiciones: Posiciones): Promise<void>;
  /** Sube un PDF a la orden a nombre de quien tiene la sesión abierta (ver `PanelRepositorio.subirArchivo`). */
  subirArchivo(codigo: string, archivo: File, alAvanzar: (fraccion: number) => void): Promise<ArchivoOrden>;
  cambiarBajaArchivo(codigo: string, id: string, baja: boolean): Promise<void>;
  enlaceArchivo(codigo: string, id: string): Promise<string>;
  crearEmpresa(datos: DatosEmpresa): Promise<Empresa>;
  editarEmpresa(id: string, datos: DatosEmpresa): Promise<void>;
  crearCuenta(email: string, empresa: string): Promise<CuentaCliente>;
  editarCuenta(uid: string, empresa: string): Promise<void>;
  crearPersonal(email: string, rol: RolPersonal): Promise<CuentaPersonal>;
  editarPersonal(uid: string, rol: RolPersonal): Promise<void>;
  crearComercial(nombre: string, email: string): Promise<CuentaComercial>;
  editarComercial(uid: string, nombre: string): Promise<void>;
  /** El comercial que consiguió el transformador, o ninguno con `undefined` (ver `PanelRepositorio.asignarComercial`). */
  asignarComercial(trafo: string, comercial: string | undefined): Promise<void>;
  reenviarAcceso(email: string): Promise<void>;
  /** Baja lógica: el registro queda guardado y se puede reactivar. */
  darDeBaja(registro: Registro, id: string): Promise<void>;
  reactivar(registro: Registro, id: string): Promise<void>;
}

/**
 * Sesión del personal y datos del taller. Cada acción guarda primero y, si salió bien, actualiza
 * la lista en pantalla; si falla, lanza el error para que lo muestre quien la pidió.
 */
export function usePanel() {
  const { sesion: sesionArea, salir } = useSesionDe("panel");
  const sesion = sesionArea && esPersonal(sesionArea.rol) ? (sesionArea as SesionPersonal) : null;
  const [taller, setTaller] = useState<{ uid: string; taller: Taller } | { uid: string; error: true } | null>(null);
  const [intento, setIntento] = useState(0);
  const uid = sesion?.uid ?? null;
  const rol = sesion?.rol ?? null;

  useEffect(() => {
    if (!uid || !rol) return;
    let activo = true;
    obtenerPanel()
      .then((repositorio) => repositorio.obtenerTaller(rol))
      .then((datos) => {
        if (activo) setTaller({ uid, taller: datos });
      })
      .catch(() => {
        if (activo) setTaller({ uid, error: true });
      });
    return () => {
      activo = false;
    };
  }, [uid, rol, intento]);

  const reintentar = useCallback(() => {
    setTaller(null);
    setIntento((n) => n + 1);
  }, []);

  const actualizar = useCallback((cambio: (t: Taller) => Taller) => {
    setTaller((actual) => (actual && "taller" in actual ? { ...actual, taller: cambio(actual.taller) } : actual));
  }, []);

  const reemplazarEquipo = useCallback(
    (codigo: string, cambios: Partial<EquipoTaller>) =>
      actualizar((t) => ({ ...t, equipos: t.equipos.map((e) => (e.codigo === codigo ? { ...e, ...cambios } : e)) })),
    [actualizar],
  );

  const acciones: AccionesPanel = {
    async guardarAvisos(limites) {
      await (await obtenerPanel()).guardarAvisos(limites);
      actualizar((t) => ({ ...t, avisos: limites }));
    },
    async cambiarEstado(equipo, estado, fecha) {
      const etapas = etapasConEstado(equipo.etapas, estado, fecha);
      await (await obtenerPanel()).guardarEstado(equipo.codigo, estado, etapas);
      reemplazarEquipo(equipo.codigo, { estado, etapas, actualizado: new Date() });
      return { codigo: equipo.codigo, estado: equipo.estado, etapas: equipo.etapas };
    },
    async corregirFechas(equipo, etapas) {
      await (await obtenerPanel()).guardarEstado(equipo.codigo, equipo.estado, etapas);
      reemplazarEquipo(equipo.codigo, { etapas, actualizado: new Date() });
      return { codigo: equipo.codigo, estado: equipo.estado, etapas: equipo.etapas };
    },
    async guardarEtapas(equipo, etapas) {
      const estado = estadoDeEtapas(etapas);
      await (await obtenerPanel()).guardarEstado(equipo.codigo, estado, etapas);
      reemplazarEquipo(equipo.codigo, { estado, etapas, actualizado: new Date() });
      return { codigo: equipo.codigo, estado: equipo.estado, etapas: equipo.etapas };
    },
    async restaurar(anterior) {
      await (await obtenerPanel()).guardarEstado(anterior.codigo, anterior.estado, anterior.etapas);
      reemplazarEquipo(anterior.codigo, { estado: anterior.estado, etapas: anterior.etapas, actualizado: new Date() });
    },
    async crearOrden(datos, empresa, ingreso) {
      const equipo = await (await obtenerPanel()).crearOrden(datos, empresa, ingreso);
      actualizar((t) => ({ ...t, equipos: [...t.equipos, equipo] }));
      return equipo;
    },
    async corregirOrdenSinTrafo(codigo, empresa, ingreso) {
      await (await obtenerPanel()).corregirOrdenSinTrafo(codigo, empresa, ingreso);
      reemplazarEquipo(codigo, { empresa, etapas: { ingresado: ingreso }, actualizado: new Date() });
    },
    async asignarTrafo(orden, trafo) {
      const { equipo, transformador } = await (await obtenerPanel()).asignarTrafo(orden, trafo);
      actualizar((t) => ({
        ...t,
        transformadores: t.transformadores.some((x) => x.id === transformador.id) ? t.transformadores : [...t.transformadores, transformador],
        equipos: t.equipos.map((e) => (e.codigo === orden.codigo ? equipo : e)),
      }));
      return equipo;
    },
    async crearTransformador(empresa, datos) {
      const transformador = await (await obtenerPanel()).crearTransformador(empresa, datos);
      actualizar((t) => ({ ...t, transformadores: [...t.transformadores, transformador] }));
      return transformador;
    },
    async editar(codigo, datos) {
      await (await obtenerPanel()).editarEquipo(codigo, datos);
      // Lo que se vació en el formulario se borra: los campos van siempre, aunque sea vacíos.
      reemplazarEquipo(codigo, {
        numeroOrden: datos.numeroOrden,
        numeroOrdenTemporal: datos.numeroOrdenTemporal,
        referencia: datos.referencia,
        motivo: datos.motivo,
        compromiso: datos.compromiso,
        actualizado: new Date(),
      });
    },
    async editarTransformador(id, datos) {
      await (await obtenerPanel()).editarTransformador(id, datos);
      actualizar((t) => {
        const transformadores = t.transformadores.map(
          (x): Transformador => (x.id === id ? { ...x, ...datos, cambiosT: conCambioDeT(x, datos.numeroT) } : x),
        );
        const editado = transformadores.find((x) => x.id === id);
        return { ...t, transformadores, equipos: t.equipos.map((e) => (e.trafo === id ? conTransformador(e, editado) : e)) };
      });
    },
    async obtenerInforme(codigo) {
      return (await obtenerPanel()).obtenerInforme(codigo);
    },
    async guardarInforme(codigo, informe) {
      await (await obtenerPanel()).guardarInforme(codigo, informe, sesion?.email ?? "");
    },
    async obtenerDatosTaller(codigo) {
      return (await obtenerPanel()).obtenerDatosTaller(codigo);
    },
    async guardarDatosTaller(codigo, datos) {
      await (await obtenerPanel()).guardarDatosTaller(codigo, datos, sesion?.email ?? "");
    },
    async obtenerProtocolo(codigo) {
      return (await obtenerPanel()).obtenerProtocolo(codigo);
    },
    async guardarProtocolo(codigo, celdas, posiciones) {
      await (await obtenerPanel()).guardarProtocolo(codigo, celdas, posiciones, sesion?.email ?? "");
    },
    async subirArchivo(codigo, archivo, alAvanzar) {
      const nuevo = await (await obtenerPanel()).subirArchivo(codigo, archivo, sesion?.email ?? "", alAvanzar);
      // Se pueden estar subiendo varios: cada uno se suma a la lista que haya cuando termina.
      actualizar((t) => ({ ...t, equipos: t.equipos.map((e) => (e.codigo === codigo ? { ...e, archivos: [...(e.archivos ?? []), nuevo] } : e)) }));
      return nuevo;
    },
    async cambiarBajaArchivo(codigo, id, baja) {
      await (await obtenerPanel()).cambiarBajaArchivo(codigo, id, baja);
      const fecha = baja ? new Date() : undefined;
      actualizar((t) => ({
        ...t,
        equipos: t.equipos.map((e) => (e.codigo === codigo ? { ...e, archivos: e.archivos?.map((a) => (a.id === id ? { ...a, baja: fecha } : a)) } : e)),
      }));
    },
    async enlaceArchivo(codigo, id) {
      return (await obtenerPanel()).enlaceArchivo(codigo, id);
    },
    async crearEmpresa(datos) {
      const empresa = await (await obtenerPanel()).crearEmpresa(datos);
      actualizar((t) => ({ ...t, empresas: [...t.empresas, empresa].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) }));
      return empresa;
    },
    async editarEmpresa(id, datos) {
      await (await obtenerPanel()).editarEmpresa(id, datos);
      const cambios = { nombre: datos.nombre, facturacion: facturacionParaGuardar(datos.facturacion) };
      actualizar((t) => ({
        ...t,
        empresas: t.empresas.map((e) => (e.id === id ? { ...e, ...cambios } : e)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      }));
    },
    async crearCuenta(email, empresa) {
      const cuenta = await (await obtenerPanel()).crearCuenta(email, empresa);
      actualizar((t) => ({ ...t, cuentas: [...t.cuentas, cuenta] }));
      return cuenta;
    },
    async editarCuenta(uid, empresa) {
      await (await obtenerPanel()).editarCuenta(uid, empresa);
      actualizar((t) => ({ ...t, cuentas: t.cuentas.map((c) => (c.uid === uid ? { ...c, empresa } : c)) }));
    },
    async crearPersonal(email, rol) {
      const cuenta = await (await obtenerPanel()).crearPersonal(email, rol);
      actualizar((t) => ({ ...t, personal: [...t.personal, cuenta] }));
      return cuenta;
    },
    async editarPersonal(uid, rol) {
      await (await obtenerPanel()).editarPersonal(uid, rol);
      actualizar((t) => ({ ...t, personal: t.personal.map((p) => (p.uid === uid ? { ...p, rol } : p)) }));
    },
    async crearComercial(nombre, email) {
      const cuenta = await (await obtenerPanel()).crearComercial(nombre, email);
      actualizar((t) => ({ ...t, comerciales: [...t.comerciales, cuenta].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) }));
      return cuenta;
    },
    async editarComercial(uid, nombre) {
      await (await obtenerPanel()).editarComercial(uid, nombre);
      actualizar((t) => ({
        ...t,
        comerciales: t.comerciales.map((c) => (c.uid === uid ? { ...c, nombre } : c)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      }));
    },
    async asignarComercial(trafo, comercial) {
      await (await obtenerPanel()).asignarComercial(trafo, comercial);
      actualizar((t) => ({ ...t, transformadores: t.transformadores.map((x) => (x.id === trafo ? { ...x, comercial } : x)) }));
    },
    async reenviarAcceso(email) {
      await (await obtenerPanel()).reenviarAcceso(email);
    },
    async darDeBaja(registro, id) {
      await (await obtenerPanel()).cambiarBaja(registro, id, true);
      actualizar((t) => conBaja(t, registro, id, new Date()));
    },
    async reactivar(registro, id) {
      await (await obtenerPanel()).cambiarBaja(registro, id, false);
      actualizar((t) => conBaja(t, registro, id, undefined));
    },
  };

  let estado: EstadoPanel = { fase: "verificando" };
  if (sesion) {
    if (!taller || taller.uid !== sesion.uid) estado = { fase: "cargando", sesion };
    else if ("taller" in taller) estado = { fase: "listo", sesion, taller: taller.taller };
    else estado = { fase: "error", sesion };
  }

  return { estado, acciones, reintentar, salir };
}
