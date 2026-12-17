import type { LimitesAvisos } from "@/lib/dominio/avisos";
import type { DatosTaller, DatosTallerGuardados } from "@/lib/dominio/datos-taller";
import type { EstadoReparacion } from "@/lib/dominio/estados";
import type { Informe, InformeGuardado } from "@/lib/dominio/informe";
import type { Celdas, Posiciones, ProtocoloGuardado } from "@/lib/dominio/protocolo";
import type {
  ArchivoOrden,
  ConsultaNueva,
  CuentaCliente,
  CuentaComercial,
  CuentaPersonal,
  DatosEmpresa,
  DatosOrden,
  DatosTransformador,
  Empresa,
  EquipoTaller,
  PortalCliente,
  PortalComercial,
  Registro,
  RolPersonal,
  SeguimientoPublico,
  Sesion,
  Taller,
  Transformador,
} from "@/lib/dominio/tipos";
import { firebaseConfigurado } from "./firebase/config";

/**
 * Contratos de acceso a datos. Los componentes solo conocen estas interfaces;
 * la implementación (Firebase hoy, Postgres/Supabase mañana) se elige acá.
 */
export interface SeguimientoRepositorio {
  /** Devuelve `null` si el código no existe. */
  obtenerPorCodigo(codigo: string): Promise<SeguimientoPublico | null>;
}

export interface ConsultasRepositorio {
  crear(consulta: ConsultaNueva): Promise<void>;
}

export interface AutenticacionRepositorio {
  /** Inicia sesión con email y contraseña. Si falla, lanza `ErrorDeIngreso`. */
  ingresar(email: string, clave: string): Promise<Sesion>;
  salir(): Promise<void>;
  /** Envía el enlace para elegir una contraseña nueva. No revela si el email tiene cuenta. */
  restablecerClave(email: string): Promise<void>;
  /** Email de la cuenta del enlace para elegir la contraseña. Si venció o ya no sirve, lanza `ErrorDeEnlace`. */
  verificarEnlaceClave(codigo: string): Promise<string>;
  /** Guarda la contraseña nueva con el código del enlace. Si falla, lanza `ErrorDeEnlace`. */
  elegirClave(codigo: string, clave: string): Promise<void>;
  /** Avisa la sesión actual y cada cambio. Devuelve la función para dejar de escuchar. */
  observarSesion(alCambiar: (sesion: Sesion | null) => void): () => void;
}

export interface PortalRepositorio {
  /** Empresa y equipos de una cuenta de cliente. `null` si la cuenta no está asociada a una empresa. */
  obtenerPortal(uid: string): Promise<PortalCliente | null>;
  /** Enlace temporal para abrir un PDF de una orden de la empresa. Si no se puede, lanza `ErrorDePanel`. */
  enlaceArchivo(codigo: string, id: string): Promise<string>;
}

export interface ComercialRepositorio {
  /**
   * Nombre y transformadores de una cuenta comercial: solo los que le asignó el administrador, sin los dados
   * de baja, cada uno con el estado de sus O.T. `null` si la cuenta no tiene un perfil comercial activo.
   */
  obtenerComercial(uid: string): Promise<PortalComercial | null>;
}

export interface PanelRepositorio {
  /**
   * Empresas, transformadores y órdenes, también los dados de baja. Solo para el personal. Las cuentas de
   * clientes, del personal y de los comerciales vienen solo si el rol puede administrarlas; si no, las listas
   * quedan vacías.
   * Las órdenes cargadas antes de que existieran los transformadores reciben uno acá, una sola vez (ver
   * `migrarTransformadores`).
   */
  obtenerTaller(rol: RolPersonal): Promise<Taller>;
  /** Cambia los límites de los avisos. Solo el administrador. */
  guardarAvisos(limites: LimitesAvisos): Promise<void>;
  /** Guarda el estado de un equipo con las fechas de sus etapas (ver `etapasConEstado`). */
  guardarEstado(codigo: string, estado: EstadoReparacion, etapas: Partial<Record<EstadoReparacion, Date>>): Promise<void>;
  /**
   * Guarda una orden de trabajo nueva, con su código de seguimiento, todavía sin transformador
   * (`faltaTrafo`): queda solo en el panel. El cliente la ve cuando se le asigna uno.
   */
  crearOrden(datos: DatosOrden, empresa: string, ingreso: Date): Promise<EquipoTaller>;
  /** Mientras no tiene transformador, la orden puede cambiar de cliente y de fecha de recepción. */
  corregirOrdenSinTrafo(codigo: string, empresa: string, ingreso: Date): Promise<void>;
  /**
   * Le asigna a una orden su transformador: uno que ya pasó por el taller (su id) o uno nuevo, que se da de
   * alta con ella. Desde acá entra como "ingresado": el cliente la ve y el código sirve en la consulta pública.
   */
  asignarTrafo(
    orden: EquipoTaller,
    trafo: string | { empresa: string; datos: DatosTransformador },
  ): Promise<{ equipo: EquipoTaller; transformador: Transformador }>;
  /** Da de alta un transformador de `empresa` sin O.T.: su primera O.T. se crea cuando llega al taller. */
  crearTransformador(empresa: string, datos: DatosTransformador): Promise<Transformador>;
  /** Reemplaza los datos de la orden: lo que no viene en `datos` se borra. */
  editarEquipo(codigo: string, datos: DatosOrden): Promise<void>;
  /**
   * Reemplaza los datos y la chapa del transformador. Sus órdenes copian la descripción nueva, que es la
   * que ve el cliente.
   */
  editarTransformador(id: string, datos: DatosTransformador): Promise<void>;
  /** Informe de diagnóstico de un equipo; `null` si todavía no tiene. */
  obtenerInforme(codigo: string): Promise<InformeGuardado | null>;
  /** Reemplaza el informe entero y anota quién lo guardó. */
  guardarInforme(codigo: string, informe: Informe, por: string): Promise<void>;
  /** Datos del taller de una reparación; `null` si todavía no tiene. */
  obtenerDatosTaller(codigo: string): Promise<DatosTallerGuardados | null>;
  /** Reemplaza los datos del taller enteros y anota quién lo guardó. */
  guardarDatosTaller(codigo: string, datos: DatosTaller, por: string): Promise<void>;
  /** Protocolo de ensayo eléctrico de una O.T.; `null` si todavía no tiene. */
  obtenerProtocolo(codigo: string): Promise<ProtocoloGuardado | null>;
  /** Reemplaza el protocolo entero y anota quién lo guardó. */
  guardarProtocolo(codigo: string, celdas: Celdas, posiciones: Posiciones, por: string): Promise<void>;
  /**
   * Sube un PDF a la orden y lo anota en ella a nombre de `por`; desde ahí lo ve también el cliente.
   * `alAvanzar` recibe cuánto se subió, de 0 a 1. Antes hay que revisarlo con `revisarPdf`.
   */
  subirArchivo(codigo: string, archivo: File, por: string, alAvanzar: (fraccion: number) => void): Promise<ArchivoOrden>;
  /** Baja lógica de un PDF de la orden: el cliente deja de verlo y el archivo queda guardado. */
  cambiarBajaArchivo(codigo: string, id: string, baja: boolean): Promise<void>;
  /** Enlace temporal para abrir un PDF de la orden. */
  enlaceArchivo(codigo: string, id: string): Promise<string>;
  crearEmpresa(datos: DatosEmpresa): Promise<Empresa>;
  /** Reemplaza el nombre y los datos de facturación: lo que no viene en `datos` se borra. */
  editarEmpresa(id: string, datos: DatosEmpresa): Promise<void>;
  /** Crea la cuenta, la asocia a la empresa y envía al cliente el email para elegir su contraseña. */
  crearCuenta(email: string, empresa: string): Promise<CuentaCliente>;
  /** Pasa la cuenta de un cliente a otra empresa. El email no se cambia desde la app. */
  editarCuenta(uid: string, empresa: string): Promise<void>;
  /** Como `crearCuenta`, pero la cuenta entra al panel con el rol elegido. */
  crearPersonal(email: string, rol: RolPersonal): Promise<CuentaPersonal>;
  editarPersonal(uid: string, rol: RolPersonal): Promise<void>;
  /** Como `crearCuenta`, pero la cuenta entra a la lista de sus transformadores, con el nombre del comercial. */
  crearComercial(nombre: string, email: string): Promise<CuentaComercial>;
  /** Cambia el nombre con el que se lo elige. El email no se cambia desde la app. */
  editarComercial(uid: string, nombre: string): Promise<void>;
  /**
   * Elige el comercial que consiguió el transformador, o ninguno con `undefined`. Desde ahí el comercial ve el
   * transformador y el estado de todas sus O.T., también las de antes. Solo el administrador.
   */
  asignarComercial(id: string, comercial: string | undefined): Promise<void>;
  /** Envía otra vez el email para elegir la contraseña, por si el anterior venció. El enlace anterior deja de servir. */
  reenviarAcceso(email: string): Promise<void>;
  /**
   * Baja lógica: nada se borra. El registro queda guardado con la fecha de baja y deja de verse o de dar
   * acceso; con `baja` en `false` se reactiva.
   */
  cambiarBaja(registro: Registro, id: string, baja: boolean): Promise<void>;
}

/**
 * `sin-almacen`: el servidor no tiene configurado Supabase Storage, donde van los PDF. `archivo-perdido`: el
 * PDF ya no está (pasa con los de prueba si se borran los datos del navegador).
 */
export type MotivoErrorDePanel =
  | "email-en-uso"
  | "email-invalido"
  | "altas-deshabilitadas"
  | "permiso"
  | "intentos"
  | "conexion"
  | "sin-almacen"
  | "archivo-perdido"
  | "desconocido";

export class ErrorDePanel extends Error {
  constructor(readonly motivo: MotivoErrorDePanel) {
    super(`No se pudo guardar: ${motivo}`);
    this.name = "ErrorDePanel";
  }
}

export type MotivoErrorDeIngreso = "credenciales" | "intentos" | "deshabilitada" | "conexion" | "desconocido";

export class ErrorDeIngreso extends Error {
  constructor(readonly motivo: MotivoErrorDeIngreso) {
    super(`No se pudo ingresar: ${motivo}`);
    this.name = "ErrorDeIngreso";
  }
}

/**
 * Por qué no sirve un enlace para elegir la contraseña: `vencido` pasó su plazo; `usado` ya se usó o lo
 * reemplazó uno más nuevo (cada email anula el anterior); `debil`, la contraseña no alcanza.
 */
export type MotivoErrorDeEnlace = "vencido" | "usado" | "debil" | "deshabilitada" | "conexion" | "desconocido";

export class ErrorDeEnlace extends Error {
  constructor(readonly motivo: MotivoErrorDeEnlace) {
    super(`El enlace no sirve: ${motivo}`);
    this.name = "ErrorDeEnlace";
  }
}

export interface Repositorios {
  seguimiento: SeguimientoRepositorio;
  consultas: ConsultasRepositorio;
}

export type ModoDatos = "firebase" | "local" | "sin-configurar";

/** Para publicar una demo con datos de prueba, aunque sea un build de producción. */
const datosDePrueba = process.env.NEXT_PUBLIC_DATOS_DE_PRUEBA === "true";

/**
 * Sin Firebase, en desarrollo se usan datos locales de prueba. En producción solo si se piden
 * con `NEXT_PUBLIC_DATOS_DE_PRUEBA`; si no, la app queda sin configurar.
 */
export const modoDatos: ModoDatos = datosDePrueba
  ? "local"
  : firebaseConfigurado
    ? "firebase"
    : process.env.NODE_ENV === "production"
      ? "sin-configurar"
      : "local";

export class ServicioNoConfiguradoError extends Error {
  constructor() {
    super("Firebase no está configurado para este entorno.");
    this.name = "ServicioNoConfiguradoError";
  }
}

let repositorios: Promise<Repositorios> | null = null;

export function obtenerRepositorios(): Promise<Repositorios> {
  repositorios ??= cargarRepositorios();
  return repositorios;
}

async function cargarRepositorios(): Promise<Repositorios> {
  if (modoDatos === "firebase") {
    const [{ SeguimientoFirestore }, { ConsultasFirestore }] = await Promise.all([
      import("./firebase/seguimiento"),
      import("./firebase/consultas"),
    ]);
    return { seguimiento: new SeguimientoFirestore(), consultas: new ConsultasFirestore() };
  }
  if (modoDatos === "local") {
    const { SeguimientoLocal, ConsultasLocal } = await import("./local");
    return { seguimiento: new SeguimientoLocal(), consultas: new ConsultasLocal() };
  }
  throw new ServicioNoConfiguradoError();
}

let autenticacion: Promise<AutenticacionRepositorio> | null = null;

/** La autenticación se carga aparte, para que las páginas públicas no descarguen Firebase Auth. */
export function obtenerAutenticacion(): Promise<AutenticacionRepositorio> {
  autenticacion ??= cargarAutenticacion();
  return autenticacion;
}

async function cargarAutenticacion(): Promise<AutenticacionRepositorio> {
  if (modoDatos === "firebase") {
    const { AutenticacionFirebase } = await import("./firebase/autenticacion");
    return new AutenticacionFirebase();
  }
  if (modoDatos === "local") {
    const { AutenticacionLocal } = await import("./local/autenticacion");
    return new AutenticacionLocal();
  }
  throw new ServicioNoConfiguradoError();
}

let portal: Promise<PortalRepositorio> | null = null;

/** Los datos del portal también se cargan aparte: solo los necesita quien ingresó como cliente. */
export function obtenerPortal(): Promise<PortalRepositorio> {
  portal ??= cargarPortal();
  return portal;
}

let comercial: Promise<ComercialRepositorio> | null = null;

/** Los datos de la lista del comercial, solo para quien ingresó con una cuenta comercial. */
export function obtenerComercial(): Promise<ComercialRepositorio> {
  comercial ??= cargarComercial();
  return comercial;
}

async function cargarComercial(): Promise<ComercialRepositorio> {
  if (modoDatos === "firebase") {
    const { ComercialFirestore } = await import("./firebase/comercial");
    return new ComercialFirestore();
  }
  if (modoDatos === "local") {
    const { ComercialLocal } = await import("./local/comercial");
    return new ComercialLocal();
  }
  throw new ServicioNoConfiguradoError();
}

let panel: Promise<PanelRepositorio> | null = null;

/** Los datos del panel, solo para quien ingresó como personal del taller. */
export function obtenerPanel(): Promise<PanelRepositorio> {
  panel ??= cargarPanel();
  return panel;
}

async function cargarPanel(): Promise<PanelRepositorio> {
  if (modoDatos === "firebase") {
    const { PanelFirestore } = await import("./firebase/panel");
    return new PanelFirestore();
  }
  if (modoDatos === "local") {
    const { PanelLocal } = await import("./local/panel");
    return new PanelLocal();
  }
  throw new ServicioNoConfiguradoError();
}

async function cargarPortal(): Promise<PortalRepositorio> {
  if (modoDatos === "firebase") {
    const { PortalFirestore } = await import("./firebase/portal");
    return new PortalFirestore();
  }
  if (modoDatos === "local") {
    const { PortalLocal } = await import("./local/portal");
    return new PortalLocal();
  }
  throw new ServicioNoConfiguradoError();
}
