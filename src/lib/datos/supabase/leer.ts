import { ESTADOS, esEstado, type EstadoReparacion } from "@/lib/dominio/estados";
import type { ArchivoOrden, SeguimientoPublico } from "@/lib/dominio/tipos";

/** Pasa a los tipos de la app lo que devuelve la base: los vacíos llegan como `null` y las fechas, como texto. */

export type Datos = Record<string, unknown>;

export const texto = (valor: unknown) => (typeof valor === "string" && valor.trim() ? valor.trim() : undefined);

export function fecha(valor: unknown): Date | undefined {
  if (typeof valor !== "string") return undefined;
  const leida = new Date(valor);
  return Number.isNaN(leida.getTime()) ? undefined : leida;
}

export const datosDe = (valor: unknown): Datos => (valor && typeof valor === "object" ? (valor as Datos) : {});

export const listaDe = (valor: unknown): Datos[] => (Array.isArray(valor) ? valor.map(datosDe) : []);

/** Las fechas de las etapas alcanzadas. `valorDe` dice de dónde sale la de cada una. */
export function leerEtapas(valorDe: (estado: EstadoReparacion) => unknown) {
  const etapas: Partial<Record<EstadoReparacion, Date>> = {};
  for (const estado of ESTADOS) {
    const cuando = fecha(valorDe(estado));
    if (cuando) etapas[estado] = cuando;
  }
  return etapas;
}

/** Un seguimiento como lo arma la base (`privado.seguimiento`); `null` si no hay o el estado no es válido. */
export function leerSeguimiento(valor: unknown): SeguimientoPublico | null {
  const datos = datosDe(valor);
  if (!esEstado(datos.estado)) return null;
  const etapas = datosDe(datos.etapas);
  return {
    codigo: texto(datos.codigo) ?? "",
    estado: datos.estado,
    equipo: texto(datos.equipo) ?? "",
    serie: texto(datos.serie),
    numeroT: texto(datos.numeroT),
    etapas: leerEtapas((estado) => etapas[estado]),
    actualizado: fecha(datos.actualizado) ?? null,
  };
}

export function leerArchivo(datos: Datos): ArchivoOrden {
  return {
    id: texto(datos.id) ?? "",
    nombre: texto(datos.nombre) ?? "Sin nombre.pdf",
    tamano: typeof datos.tamano === "number" ? datos.tamano : 0,
    subido: fecha(datos.subido) ?? new Date(0),
    por: texto(datos.por) ?? "",
    baja: fecha(datos.baja),
  };
}
