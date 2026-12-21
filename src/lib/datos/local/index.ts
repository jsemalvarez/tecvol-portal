import type { ConsultaNueva, SeguimientoPublico } from "@/lib/dominio/tipos";
import type { ConsultasRepositorio, SeguimientoRepositorio } from "../repositorios";
import { esperar, leerDatos } from "./datos";

export { CODIGOS_DE_PRUEBA } from "./datos";

export class SeguimientoLocal implements SeguimientoRepositorio {
  async obtenerPorCodigo(codigo: string): Promise<SeguimientoPublico | null> {
    await esperar(450);
    const datos = leerDatos();
    const equipo = datos.equipos.find((e) => e.codigo === codigo);
    // Un equipo dado de baja o sin transformador se trata como un código que no existe, como en la base.
    if (!equipo || equipo.baja || equipo.faltaTrafo) return null;
    const temporal = datos.transformadores.find((t) => t.id === equipo.trafo)?.provisorio;
    // Solo los datos públicos, como en la base: el N.º de trafo, si no es temporal, y el N.º T.
    return {
      codigo,
      estado: equipo.estado,
      equipo: equipo.equipo,
      serie: temporal ? undefined : equipo.serie,
      numeroT: equipo.numeroT,
      etapas: equipo.etapas,
      actualizado: equipo.actualizado,
    };
  }
}

export class ConsultasLocal implements ConsultasRepositorio {
  async crear(consulta: ConsultaNueva): Promise<void> {
    await esperar(600);
    console.info("[modo local] Consulta recibida (no se guarda):", consulta);
  }
}
