import type { RolPersonal } from "./roles";

/** Lo que el administrador manda para crear una cuenta. El tipo dice a dónde entra y qué otro dato lleva. */
export type CuentaNueva =
  | { tipo: "cliente"; email: string; empresa: string }
  | { tipo: "personal"; email: string; rol: RolPersonal }
  | { tipo: "comercial"; email: string; nombre: string };
