import { ErrorDePanel, type MotivoErrorDePanel } from "../repositorios";

/** Lo que tienen en común los errores de la base, de la autenticación y de los archivos de Supabase. */
interface ErrorSupabase {
  name?: string;
  code?: string;
  message?: string;
}

/** El pedido no llegó o no volvió: no hay conexión, o Supabase no responde. */
export function esDeConexion(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, code, message } = error as ErrorSupabase;
  if (name === "AuthRetryableFetchError") return true;
  return !code && /failed to fetch|fetch failed|networkerror|load failed/i.test(message ?? "");
}

/** Códigos de Supabase traducidos a los motivos que el panel sabe explicar. */
function motivo(error: unknown): MotivoErrorDePanel {
  if (esDeConexion(error)) return "conexion";
  switch ((error as ErrorSupabase | null)?.code) {
    // Sin permiso, o con una sesión que ya no vale.
    case "42501":
    case "PGRST301":
    case "PGRST302":
    case "PGRST303":
    case "AccessDenied":
      return "permiso";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "intentos";
    default:
      return "desconocido";
  }
}

export function errorDePanel(error: unknown): ErrorDePanel {
  if (error instanceof ErrorDePanel) return error;
  const propio = new ErrorDePanel(motivo(error));
  if (propio.motivo === "desconocido") console.error("Supabase respondió con un error:", error);
  return propio;
}

/** Los datos de un pedido a Supabase. Si falla, lanza `ErrorDePanel` con un motivo que la interfaz sabe explicar. */
export async function pedir<R extends { data: unknown; error: unknown }>(pedido: PromiseLike<R>): Promise<Extract<R, { error: null }>["data"]> {
  let respuesta: R;
  try {
    respuesta = await pedido;
  } catch (error) {
    throw errorDePanel(error);
  }
  if (respuesta.error) throw errorDePanel(respuesta.error);
  return respuesta.data;
}

/**
 * Para los cambios: la base no avisa con un error si quien pide no puede tocar esa fila, simplemente no cambia
 * ninguna. El pedido tiene que devolver las filas cambiadas (`select`).
 */
export async function cambiar<T>(pedido: PromiseLike<{ data: T[]; error: null } | { data: null; error: object }>): Promise<T> {
  const [fila] = await pedir(pedido);
  if (!fila) throw new ErrorDePanel("permiso");
  return fila;
}
