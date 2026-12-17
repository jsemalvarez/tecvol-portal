import { armarTrafosComercial } from "@/lib/dominio/comercial";
import type { PortalComercial } from "@/lib/dominio/tipos";
import type { ComercialRepositorio } from "../repositorios";
import { esperar, leerDatos } from "./datos";

/** Lista del comercial para desarrollar sin Firebase. En producción, solo en una demo (ver `modoDatos`). */
export class ComercialLocal implements ComercialRepositorio {
  async obtenerComercial(uid: string): Promise<PortalComercial | null> {
    await esperar(600);
    const datos = leerDatos();
    const perfil = datos.comerciales.find((c) => c.uid === uid);
    if (!perfil || perfil.baja) return null;
    // Como en Firestore: sin lo dado de baja, y de cada O.T. solo lo público (el estado y las etapas).
    const trafos = datos.transformadores.filter((t) => t.comercial === uid && !t.baja);
    const ids = new Set(trafos.map((t) => t.id));
    const ordenes = datos.equipos
      .filter((e) => ids.has(e.trafo) && !e.baja && !e.faltaTrafo)
      .map((e) => ({ codigo: e.codigo, estado: e.estado, equipo: e.equipo, etapas: e.etapas, actualizado: e.actualizado, trafo: e.trafo }));
    const nombreEmpresa = (id: string) => datos.empresas.find((e) => e.id === id)?.nombre ?? "";
    return {
      nombre: perfil.nombre,
      trafos: armarTrafosComercial(
        trafos.map((t) => ({ ...t, nombreEmpresa: nombreEmpresa(t.empresa) })),
        ordenes,
      ),
    };
  }
}
