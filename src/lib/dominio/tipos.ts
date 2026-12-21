import type { LimitesAvisos } from "./avisos";
import type { EstadoReparacion } from "./estados";
import type { Facturacion } from "./facturacion";
import type { Placa, Uso } from "./placa";
import type { Rol, RolPersonal } from "./roles";

export type { Rol, RolPersonal } from "./roles";

/** Lo que se puede dar de baja en el panel. La baja es lógica: queda guardado con la fecha y se puede reactivar. */
export type Registro = "equipo" | "transformador" | "empresa" | "cuenta" | "personal" | "comercial";

/**
 * El seguimiento público de una orden: solo lo que puede ver cualquiera que tenga el código. Nada de la
 * empresa ni de presupuestos; sí los números del transformador, para que el cliente sepa cuál es.
 */
export interface SeguimientoPublico {
  codigo: string;
  estado: EstadoReparacion;
  /** Descripción básica del equipo, p. ej. "Transformador trifásico 315 kVA · 13,2/0,4 kV". */
  equipo: string;
  /**
   * N.º de trafo, el de fábrica (en algunas chapas, N.º de serie o de fabricación). La consulta pública no lo da
   * si es temporal (NT-0001), que al cliente no le dice nada.
   */
  serie?: string;
  /** N.º T: el número interno que le pone la empresa al transformador. */
  numeroT?: string;
  /** Fecha de inicio de cada etapa alcanzada. */
  etapas: Partial<Record<EstadoReparacion, Date>>;
  actualizado: Date | null;
}

/**
 * Equipo de una empresa cliente, tal como lo ve en el portal: los datos públicos del seguimiento más
 * los privados de la orden, que solo lee la empresa dueña.
 */
export interface EquipoCliente extends SeguimientoPublico {
  /** Cómo identifica el cliente a este equipo, p. ej. "Subestación Barrio Norte". */
  referencia?: string;
  /** Los PDF de la orden. En el portal llegan solo los que no están dados de baja. */
  archivos?: ArchivoOrden[];
}

/**
 * Un PDF de una orden de trabajo: un ensayo, un presupuesto, un informe… Lo sube el personal y lo ve también
 * el cliente de la empresa en su portal. El archivo está en Supabase Storage; la orden guarda estos datos.
 */
export interface ArchivoOrden {
  id: string;
  /** El nombre que tenía en la computadora de quien lo subió. */
  nombre: string;
  /** En bytes. */
  tamano: number;
  subido: Date;
  /** Email de quien lo subió. */
  por: string;
  /** Fecha de baja: se subió por error o ya no corresponde. El cliente deja de verlo; el archivo queda guardado. */
  baja?: Date;
}

/** Lo que ve una cuenta de cliente en el portal: su empresa y sus equipos. */
export interface PortalCliente {
  empresa: string;
  equipos: EquipoCliente[];
}

/** Empresa cliente del taller (tabla `empresas`). */
export interface Empresa {
  id: string;
  nombre: string;
  /** Para el certificado y la factura. Puede faltar: las empresas se crean con solo el nombre. */
  facturacion?: Facturacion;
  /** Fecha de baja: ya no aparece para registrar equipos. Antes hay que dar de baja sus cuentas. */
  baja?: Date;
}

/** Lo que se carga al crear o editar una empresa. El jefe de taller la crea con solo el nombre; la facturación es del administrador. */
export type DatosEmpresa = Pick<Empresa, "nombre" | "facturacion">;

/** Cuenta de cliente asociada a una empresa (tabla `clientes`). */
export interface CuentaCliente {
  uid: string;
  email: string;
  empresa: string;
  /** Fecha de baja: la cuenta ya no puede ingresar. */
  baja?: Date;
}

/** Cuenta del personal de Tecvol (tabla `personal`): entra al panel con los permisos de su rol. */
export interface CuentaPersonal {
  uid: string;
  email: string;
  rol: RolPersonal;
  /** Fecha de baja: la cuenta ya no puede ingresar. */
  baja?: Date;
}

/**
 * Perfil comercial (tabla `comerciales`): alguien de afuera de Tecvol que le consigue transformadores al taller.
 * Entra con su cuenta y ve solo los transformadores que el administrador le asignó, con su estado.
 */
export interface CuentaComercial {
  uid: string;
  /** Cómo lo ve el administrador al elegirlo en un transformador, p. ej. "Juan Pérez". */
  nombre: string;
  email: string;
  /** Fecha de baja: la cuenta ya no puede ingresar. Sus transformadores lo siguen nombrando. */
  baja?: Date;
}

/**
 * Un transformador (tabla `transformadores`): la máquina, que pasa por el taller una o más veces, cada vez
 * con una orden de trabajo. Es siempre del mismo cliente: no se vende ni pasa de una empresa a otra.
 */
export interface Transformador {
  id: string;
  empresa: string;
  /**
   * N.º de trafo: el de fábrica, en la chapa. Si no se ve o no lo tiene, uno temporal (`NT-0001`) hasta que
   * se corrija; `provisorio` dice que es temporal.
   */
  numero: string;
  provisorio?: boolean;
  /**
   * N.º T: el número interno que le pone el cliente. No todos lo usan. El cliente puede cambiárselo o
   * pasárselo a otro transformador: entre los activos de un cliente no se repite, y cada O.T. guarda el que
   * tenía al ingresar (ver `historialNumeroT`).
   */
  numeroT?: string;
  /**
   * Los N.º T que tuvo antes, con la fecha en que dejó de tenerlos: así se sabe que lo tuvo aunque no haya
   * ingresado al taller con él. Lo anota el repositorio al cambiar el N.º T (ver `conCambioDeT`).
   */
  cambiosT?: CambioT[];
  /** Descripción pública, armada con la chapa (ver `describirEquipo`). La copian sus órdenes. */
  equipo: string;
  uso?: Uso;
  placa?: Placa;
  /**
   * El UID del comercial que lo consiguió, si lo trajo uno (ver `CuentaComercial`). Lo elige solo el
   * administrador, desde la ficha del transformador, con `asignarComercial`.
   */
  comercial?: string;
  /** Fecha de baja: se destruyó o el cliente ya no lo tiene. Sus órdenes quedan y su N.º T queda libre. */
  baja?: Date;
}

/** Un N.º T que tuvo un transformador y la fecha en que dejó de tenerlo. */
export interface CambioT {
  numeroT: string;
  hasta: Date;
}

/**
 * Lo que se carga de un transformador. El cliente se elige al darlo de alta y no cambia; los N.º T de antes
 * los anota el repositorio.
 */
export type DatosTransformador = Omit<Transformador, "id" | "empresa" | "baja" | "cambiosT" | "comercial">;

/**
 * Datos de una orden de trabajo que carga el personal. Lo del transformador (cliente, números y chapa)
 * va en el transformador.
 */
export interface DatosOrden {
  /**
   * N.º de la orden de trabajo del sistema de gestión de la empresa, con el que después se factura. Es
   * obligatorio; como a veces llega después del ingreso, se puede usar uno temporal (`TEMP-0001`) y
   * cambiarlo después. Varias órdenes facturadas juntas lo comparten.
   */
  numeroOrden: string;
  /** El N.º de O.T. es uno temporal: falta cargar el del sistema de gestión. */
  numeroOrdenTemporal?: boolean;
  /** Cómo llama el cliente al transformador o dónde estaba instalado, p. ej. "Subestación Barrio Norte". */
  referencia?: string;
  /** Lo que informa el cliente al mandarlo: la falla, una pérdida de aceite, un mantenimiento… */
  motivo?: string;
  /** Para cuándo se le prometió a la empresa. La lleva la etiqueta interna; el portal no la muestra. */
  compromiso?: Date;
}

/**
 * Un equipo como lo ve el personal: una orden de trabajo, con el seguimiento, sus datos y lo de su
 * transformador (el cliente, los números, la descripción y la chapa), copiado al leerla (ver `conTransformador`).
 */
export interface EquipoTaller extends EquipoCliente {
  /** El transformador de esta orden: lo comparten todas sus órdenes (ver `ordenesDelTrafo`). Vacío mientras `faltaTrafo`. */
  trafo: string;
  /**
   * Se guardó la orden y todavía no tiene transformador: está solo en el panel, con su código. Hasta que lo
   * tenga, el cliente no la ve y el código no sirve en la consulta pública.
   */
  faltaTrafo?: boolean;
  empresa: string;
  /** Las cargadas antes de que fuera obligatorio pueden no tenerlo. */
  numeroOrden?: string;
  numeroOrdenTemporal?: boolean;
  motivo?: string;
  compromiso?: Date;
  /** El N.º T que tiene hoy el transformador. `serie` es su N.º de trafo, el de fábrica. */
  numeroT?: string;
  /**
   * El N.º T con el que ingresó: el que tenía el transformador al crear la O.T. No cambia si después se lo
   * cambian, así se puede seguir el número de un transformador a otro.
   */
  numeroTIngreso?: string;
  uso?: Uso;
  placa?: Placa;
  /** Fecha de baja: el cliente deja de verlo y su código deja de funcionar en la consulta pública. */
  baja?: Date;
}

/** La orden con lo de su transformador: el cliente, los números, la descripción y la chapa. */
export function conTransformador(orden: EquipoTaller, trafo: Transformador | undefined): EquipoTaller {
  if (!trafo) return orden;
  return {
    ...orden,
    empresa: trafo.empresa,
    equipo: trafo.equipo || orden.equipo,
    serie: trafo.numero,
    numeroT: trafo.numeroT,
    uso: trafo.uso,
    placa: trafo.placa,
  };
}

/** Todo lo que maneja el panel del taller. Las cuentas solo las lee quien puede administrarlas. */
export interface Taller {
  empresas: Empresa[];
  transformadores: Transformador[];
  equipos: EquipoTaller[];
  cuentas: CuentaCliente[];
  personal: CuentaPersonal[];
  /** Los perfiles comerciales: solo los lee quien puede administrarlos; si no, la lista queda vacía. */
  comerciales: CuentaComercial[];
  /** Días que puede llevar un equipo antes de que el panel avise (ver `demorasDe`). */
  avisos: LimitesAvisos;
}

/** El taller con un registro dado de baja en `baja`, o reactivado si `baja` es `undefined`. */
export function conBaja<T extends Omit<Taller, "avisos">>(taller: T, registro: Registro, id: string, baja: Date | undefined): T {
  switch (registro) {
    case "equipo":
      return { ...taller, equipos: taller.equipos.map((e) => (e.codigo === id ? { ...e, baja } : e)) };
    case "transformador":
      return { ...taller, transformadores: taller.transformadores.map((t) => (t.id === id ? { ...t, baja } : t)) };
    case "empresa":
      return { ...taller, empresas: taller.empresas.map((e) => (e.id === id ? { ...e, baja } : e)) };
    case "cuenta":
      return { ...taller, cuentas: taller.cuentas.map((c) => (c.uid === id ? { ...c, baja } : c)) };
    case "personal":
      return { ...taller, personal: taller.personal.map((p) => (p.uid === id ? { ...p, baja } : p)) };
    case "comercial":
      return { ...taller, comerciales: taller.comerciales.map((c) => (c.uid === id ? { ...c, baja } : c)) };
  }
}

export const activos = <T extends { baja?: Date }>(registros: T[]) => registros.filter((r) => !r.baja);

/**
 * Un transformador como lo ve su comercial: los números, la empresa, la descripción y el estado de cada vez que
 * pasó por el taller. Nada de las O.T. (motivo, PDF, informes) ni de la empresa más que su nombre.
 */
export interface TrafoComercial {
  id: string;
  /** N.º de trafo, el de fábrica, o uno temporal (`provisorio`). */
  numero: string;
  provisorio?: boolean;
  /** El N.º T que le puso la empresa, si tiene. */
  numeroT?: string;
  /** El nombre de la empresa dueña. */
  empresa: string;
  /** Descripción armada con la chapa, la misma de la consulta pública. */
  equipo: string;
  /** El seguimiento de cada O.T. que tuvo, de la más nueva a la más vieja. Vacío si todavía no ingresó. */
  ordenes: SeguimientoPublico[];
}

/** Lo que ve una cuenta comercial: su nombre y los transformadores que consiguió. */
export interface PortalComercial {
  nombre: string;
  trafos: TrafoComercial[];
}

/** Consulta de un cliente potencial desde la página pública. */
export interface ConsultaNueva {
  empresa: string;
  nombre: string;
  email: string;
  telefono?: string;
  localidad?: string;
  equipo?: string;
  descripcion: string;
}

/** Usuario con la sesión iniciada. */
export interface Sesion {
  uid: string;
  email: string;
  rol: Rol;
}
