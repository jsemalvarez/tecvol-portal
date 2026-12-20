/** Roles del personal de Tecvol. Cada uno entra al panel con distintos permisos. */
export type RolPersonal = "administrador" | "jefe-taller";

/**
 * Quién ingresa: el cliente va al portal; el personal del taller, al panel; el comercial (alguien de afuera que
 * le consigue transformadores al taller), a la lista de los suyos, solo para mirar.
 */
export type Rol = "cliente" | "comercial" | RolPersonal;

export const ROLES_PERSONAL: readonly RolPersonal[] = ["administrador", "jefe-taller"];

export const NOMBRES_ROL: Record<Rol, string> = {
  administrador: "Administrador",
  "jefe-taller": "Jefe de taller",
  cliente: "Cliente",
  comercial: "Comercial",
};

/** Qué puede hacer cada rol del personal, para elegirlo al crear una cuenta. */
export const DESCRIPCIONES_ROL: Record<RolPersonal, string> = {
  administrador: "Todo el panel: equipos, empresas, cuentas de empresas, comerciales y cuentas del personal.",
  "jefe-taller":
    "Registra equipos, cambia su estado, corrige sus datos, carga el informe, los datos del taller y los PDF, y da de baja transformadores. Crea empresas con solo el nombre. No da de baja O.T. ni maneja los datos de facturación de las empresas ni las cuentas.",
};

/**
 * - `equipos`: registrar equipos y actualizarlos (datos, estado, informe, datos del taller y PDF, que también
 *   da de baja).
 * - `baja-equipos`: dar de baja una O.T. y reactivarla.
 * - `baja-transformadores`: dar de baja un transformador (se destruyó o el cliente ya no lo tiene) y reactivarlo.
 * - `crear-empresas`: crear una empresa con solo el nombre, desde el formulario de una O.T. o de un transformador.
 * - `empresas`: la sección «Empresas y cuentas»: crear empresas con sus datos de facturación, verlos, editarlos y
 *   dar de baja empresas.
 * - `cuentas`: crear, editar y dar de baja cuentas de clientes y del personal.
 * - `comerciales`: crear, editar y dar de baja los perfiles comerciales, y elegir el comercial de cada
 *   transformador.
 * - `avisos`: cambiar los días que puede llevar un equipo antes de que el panel avise.
 */
export type Permiso =
  | "equipos"
  | "baja-equipos"
  | "baja-transformadores"
  | "crear-empresas"
  | "empresas"
  | "cuentas"
  | "comerciales"
  | "avisos";

/** Los permisos de la base (`supabase/migrations`) aplican lo mismo: si cambia acá, cambia allá. */
const PERMISOS: Record<RolPersonal, readonly Permiso[]> = {
  administrador: ["equipos", "baja-equipos", "baja-transformadores", "crear-empresas", "empresas", "cuentas", "comerciales", "avisos"],
  "jefe-taller": ["equipos", "baja-transformadores", "crear-empresas"],
};

export function esRolPersonal(valor: unknown): valor is RolPersonal {
  return ROLES_PERSONAL.includes(valor as RolPersonal);
}

export function esRol(valor: unknown): valor is Rol {
  return valor === "cliente" || valor === "comercial" || esRolPersonal(valor);
}

/** El personal del taller entra al panel; el cliente y el comercial, no. */
export function esPersonal(rol: Rol): rol is RolPersonal {
  return esRolPersonal(rol);
}

export function puede(rol: Rol, permiso: Permiso): boolean {
  return esPersonal(rol) && PERMISOS[rol].includes(permiso);
}
