import type { SeguimientoPublico } from "@/lib/dominio/tipos";
import type { SeguimientoRepositorio } from "../repositorios";
import { obtenerCliente } from "./cliente";
import { pedir } from "./errores";
import { leerSeguimiento } from "./leer";

/**
 * La consulta pública. Sin cuenta no se lee ninguna tabla: `seguimiento_publico` devuelve los datos públicos de un
 * código exacto, y nada si no existe, si está dado de baja o si la orden todavía no tiene transformador.
 */
export class SeguimientoSupabase implements SeguimientoRepositorio {
  async obtenerPorCodigo(codigo: string): Promise<SeguimientoPublico | null> {
    return leerSeguimiento(await pedir(obtenerCliente().rpc("seguimiento_publico", { p_codigo: codigo })));
  }
}
