import type { EquipoCliente, PortalCliente } from "@/lib/dominio/tipos";
import type { PortalRepositorio } from "../repositorios";
import { enlacePdf } from "./archivos";
import { obtenerCliente } from "./cliente";
import { pedir } from "./errores";
import { datosDe, leerArchivo, leerSeguimiento, listaDe, texto } from "./leer";

/**
 * Portal de una cuenta de cliente. El cliente no lee ninguna tabla: `mi_portal` arma lo que muestra la página, con la
 * empresa de la cuenta que pide, sus órdenes activas que ya tienen transformador y los PDF activos de cada una.
 */
export class PortalSupabase implements PortalRepositorio {
  /** La ruta de cada PDF del portal, por su id: hace falta para pedir el enlace. */
  private rutas = new Map<string, string>();

  // El `uid` no se manda: la base usa el de la sesión.
  async obtenerPortal(): Promise<PortalCliente | null> {
    const portal = await pedir(obtenerCliente().rpc("mi_portal"));
    if (!portal) return null;
    const { empresa, equipos } = datosDe(portal);
    return {
      empresa: texto(empresa) ?? "",
      equipos: listaDe(equipos).flatMap((datos): EquipoCliente[] => {
        const publico = leerSeguimiento(datos);
        if (!publico) return [];
        const archivos = listaDe(datos.archivos);
        for (const { id, ruta } of archivos) this.rutas.set(String(id), String(ruta));
        return [{ ...publico, referencia: texto(datos.referencia), serie: texto(datos.serie), archivos: archivos.map(leerArchivo) }];
      }),
    };
  }

  async enlaceArchivo(_codigo: string, id: string): Promise<string> {
    return enlacePdf(this.rutas.get(id));
  }
}
