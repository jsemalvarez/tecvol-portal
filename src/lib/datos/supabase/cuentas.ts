import type { CuentaNueva } from "@/lib/dominio/cuentas";
import { ErrorDePanel, type MotivoErrorDePanel } from "../repositorios";
import { obtenerCliente } from "./cliente";
import { pedir } from "./errores";

const MOTIVOS_RUTA: readonly MotivoErrorDePanel[] = ["email-en-uso", "email-invalido", "altas-deshabilitadas", "permiso", "conexion", "desconocido"];

/** El email con el enlace para elegir la contraseña. Si el email no tiene cuenta no se informa: Supabase responde igual. */
export async function enviarEnlaceClave(email: string): Promise<void> {
  await pedir(obtenerCliente().auth.resetPasswordForEmail(email));
}

/**
 * Crea una cuenta y le envía el email para elegir la contraseña. Las crea el servidor (`/api/cuentas`), que tiene la
 * clave secreta: el navegador no puede. Devuelve su UID.
 */
export async function crearCuentaEnServidor(cuenta: CuentaNueva): Promise<string> {
  const { session } = await pedir(obtenerCliente().auth.getSession());
  if (!session) throw new ErrorDePanel("permiso");
  let respuesta: Response;
  try {
    respuesta = await fetch("/api/cuentas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(cuenta),
    });
  } catch {
    throw new ErrorDePanel("conexion");
  }
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new ErrorDePanel(MOTIVOS_RUTA.includes(datos.error) ? datos.error : "desconocido");
  try {
    await enviarEnlaceClave(cuenta.email);
  } catch {
    // La cuenta ya existe: volver a crearla diría que el email está en uso. Hay que reenviarle el email.
    throw new ErrorDePanel("email-sin-enviar");
  }
  return datos.uid;
}
