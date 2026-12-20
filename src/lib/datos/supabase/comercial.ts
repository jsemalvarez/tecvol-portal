import type { PortalComercial, TrafoComercial } from "@/lib/dominio/tipos";
import type { ComercialRepositorio } from "../repositorios";
import { obtenerCliente } from "./cliente";
import { pedir } from "./errores";
import { datosDe, leerSeguimiento, listaDe, texto } from "./leer";

/**
 * Lista de una cuenta comercial. El comercial no lee ninguna tabla: `mis_transformadores` arma lo que muestra la
 * página, con los transformadores activos que le asignó el administrador y el seguimiento de cada O.T., de la más
 * nueva a la más vieja.
 */
export class ComercialSupabase implements ComercialRepositorio {
  // El `uid` no se manda: la base usa el de la sesión.
  async obtenerComercial(): Promise<PortalComercial | null> {
    const comercial = await pedir(obtenerCliente().rpc("mis_transformadores"));
    if (!comercial) return null;
    const { nombre, trafos } = datosDe(comercial);
    return {
      nombre: texto(nombre) ?? "",
      trafos: listaDe(trafos).map((t): TrafoComercial => ({
        id: texto(t.id) ?? "",
        numero: texto(t.numero) ?? "Sin número",
        ...(t.provisorio === true ? { provisorio: true } : {}),
        numeroT: texto(t.numeroT),
        empresa: texto(t.empresa) ?? "",
        equipo: texto(t.equipo) ?? "Transformador",
        ordenes: listaDe(t.ordenes).flatMap((o) => leerSeguimiento(o) ?? []),
      })),
    };
  }
}
