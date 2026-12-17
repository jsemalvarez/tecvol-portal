import { indiceEstado } from "./estados";
import type { SeguimientoPublico, TrafoComercial, Transformador } from "./tipos";

/** El seguimiento de una O.T. con el transformador al que pertenece, como lo lee la cuenta comercial. */
export type OrdenComercial = SeguimientoPublico & { trafo: string };

const ingresoDe = (orden: SeguimientoPublico) => orden.etapas.ingresado?.getTime() ?? 0;
const entregada = (orden: SeguimientoPublico) => Number(orden.estado === "entregado");
/** Como en la ficha del transformador: si ingresaron el mismo día, la que sigue en el taller es la más nueva. */
const masNuevaPrimero = (a: SeguimientoPublico, b: SeguimientoPublico) => ingresoDe(b) - ingresoDe(a) || entregada(a) - entregada(b);

/**
 * Los transformadores de un comercial con el seguimiento de sus O.T., de la más nueva a la más vieja. Los
 * transformadores y las O.T. dadas de baja ya no le corresponden: quien llama los filtra antes.
 */
export function armarTrafosComercial(
  trafos: (Pick<Transformador, "id" | "numero" | "provisorio" | "numeroT" | "equipo"> & { nombreEmpresa: string })[],
  ordenes: OrdenComercial[],
): TrafoComercial[] {
  return trafos.map((t) => ({
    id: t.id,
    numero: t.numero,
    ...(t.provisorio ? { provisorio: true } : {}),
    ...(t.numeroT ? { numeroT: t.numeroT } : {}),
    empresa: t.nombreEmpresa,
    equipo: t.equipo,
    ordenes: ordenes
      .filter((o) => o.trafo === t.id)
      .map(({ trafo: _trafo, ...orden }) => orden)
      .sort(masNuevaPrimero),
  }));
}

/** La O.T. que dice dónde está hoy el transformador: la más nueva. `undefined` si todavía no ingresó. */
export const ordenActual = (trafo: TrafoComercial): SeguimientoPublico | undefined => trafo.ordenes[0];

/** Fecha en que la O.T. llegó a su estado actual. */
export const desdeDe = (orden: SeguimientoPublico) => orden.etapas[orden.estado] ?? orden.actualizado ?? null;

const masReciente = (a: TrafoComercial, b: TrafoComercial) =>
  (desdeDe(ordenActual(b)!)?.getTime() ?? 0) - (desdeDe(ordenActual(a)!)?.getTime() ?? 0);

/**
 * Los transformadores en el orden de lectura de la lista: los que están en el taller (los más avanzados
 * primero), los entregados (el último primero) y los que todavía no ingresaron, por N.º de trafo.
 */
export function agruparTrafosComercial(trafos: TrafoComercial[]) {
  const enTaller = trafos
    .filter((t) => ordenActual(t) && ordenActual(t)!.estado !== "entregado")
    .sort((a, b) => indiceEstado(ordenActual(b)!.estado) - indiceEstado(ordenActual(a)!.estado) || masReciente(a, b));
  const entregados = trafos.filter((t) => ordenActual(t)?.estado === "entregado").sort(masReciente);
  const sinIngresar = trafos.filter((t) => !ordenActual(t)).sort((a, b) => a.numero.localeCompare(b.numero, "es"));
  return { enTaller, entregados, sinIngresar };
}
