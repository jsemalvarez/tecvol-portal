import type { ConsultaNueva } from "@/lib/dominio/tipos";
import type { ConsultasRepositorio } from "../repositorios";
import { obtenerCliente } from "./cliente";
import { pedir } from "./errores";

/** Guarda la consulta. La base valida los campos y los largos, y solo el personal las lee: por eso no pide la fila. */
export class ConsultasSupabase implements ConsultasRepositorio {
  async crear({ empresa, nombre, email, telefono, localidad, equipo, descripcion }: ConsultaNueva): Promise<void> {
    await pedir(
      obtenerCliente()
        .from("consultas")
        .insert({
          empresa,
          nombre,
          email,
          telefono: telefono || null,
          localidad: localidad || null,
          equipo: equipo || null,
          descripcion,
        }),
    );
  }
}
