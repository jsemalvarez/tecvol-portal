import type { Session, User } from "@supabase/supabase-js";
import { esRol } from "@/lib/dominio/roles";
import type { Sesion } from "@/lib/dominio/tipos";
import {
  ErrorDeEnlace,
  ErrorDeIngreso,
  type AutenticacionRepositorio,
  type MotivoErrorDeEnlace,
  type MotivoErrorDeIngreso,
} from "../repositorios";
import { crearClienteAparte, obtenerCliente, type Cliente } from "./cliente";
import { esDeConexion } from "./errores";
import { datosDe, texto } from "./leer";

const codigoDe = (error: unknown) => (error as { code?: string } | null)?.code;

/** Códigos de Supabase Auth traducidos a los motivos que la interfaz sabe explicar. */
function motivo(error: unknown): MotivoErrorDeIngreso {
  if (esDeConexion(error)) return "conexion";
  switch (codigoDe(error)) {
    case "invalid_credentials":
    case "validation_failed":
    case "email_address_invalid":
      return "credenciales";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "intentos";
    case "user_banned":
      return "deshabilitada";
    default:
      console.error("Supabase Auth respondió con un error:", error);
      return "desconocido";
  }
}

function motivoEnlace(error: unknown): MotivoErrorDeEnlace {
  if (esDeConexion(error)) return "conexion";
  switch (codigoDe(error)) {
    // Supabase da el mismo código si venció o si ya se usó.
    case "otp_expired":
      return "vencido";
    case "user_not_found":
    case "session_not_found":
    case "session_expired":
      return "usado";
    case "weak_password":
      return "debil";
    case "user_banned":
      return "deshabilitada";
    default:
      console.error("Supabase Auth respondió con un error:", error);
      return "desconocido";
  }
}

/** Con qué entra la cuenta lo dice la base (`mi_rol`). Una dada de baja no entra: lanza `ErrorDeIngreso("deshabilitada")`. */
async function sesionDe(usuario: User): Promise<Sesion> {
  const { data: rol, error } = await obtenerCliente().rpc("mi_rol");
  if (error) throw error;
  if (rol === "deshabilitada") throw new ErrorDeIngreso("deshabilitada");
  if (!esRol(rol)) throw new Error(`Rol desconocido: ${rol}`);
  return { uid: usuario.id, email: usuario.email ?? "", rol };
}

/** Cuánto vale el rol ya consultado, en milisegundos. Es solo para la pantalla: los permisos los revisa la base en cada pedido. */
const VIGENCIA_ROL = 60 * 1000;

let verificada: { token: string; hasta: number; sesion: Promise<Sesion> } | null = null;

/** La sesión con su rol. Al ingresar la piden el formulario y la página de destino a la vez: va una sola consulta. */
function verificar({ access_token: token, user }: Session): Promise<Sesion> {
  if (verificada?.token === token && Date.now() < verificada.hasta) return verificada.sesion;
  const sesion = sesionDe(user);
  verificada = { token, hasta: Date.now() + VIGENCIA_ROL, sesion };
  // Si falló, la próxima vez se consulta de nuevo.
  sesion.catch(() => {
    if (verificada?.sesion === sesion) verificada = null;
  });
  return sesion;
}

/** Cierra la sesión solo en este navegador: sin `local`, Supabase la cierra en todos los de esa cuenta. */
const cerrar = () => obtenerCliente().auth.signOut({ scope: "local" });

export class AutenticacionSupabase implements AutenticacionRepositorio {
  /** El enlace del email que ya se canjeó: sirve una sola vez, y la contraseña puede no alcanzar en el primer intento. */
  private enlace: { codigo: string; cliente: Cliente } | null = null;

  async ingresar(email: string, clave: string): Promise<Sesion> {
    try {
      const { data, error } = await obtenerCliente().auth.signInWithPassword({ email, password: clave });
      if (error) throw error;
      return await verificar(data.session);
    } catch (error) {
      if (!(error instanceof ErrorDeIngreso)) throw new ErrorDeIngreso(motivo(error));
      await cerrar();
      throw error;
    }
  }

  async salir(): Promise<void> {
    await cerrar();
  }

  async restablecerClave(email: string): Promise<void> {
    // Un email sin cuenta no da error, para no revelar quién tiene cuenta.
    const { error } = await obtenerCliente().auth.resetPasswordForEmail(email);
    if (error) throw new ErrorDeIngreso(motivo(error));
  }

  async verificarEnlaceClave(codigo: string): Promise<string> {
    // Solo lee el código, no lo gasta: abrir el enlace no lo inutiliza; guardar la contraseña, sí.
    const { data, error } = await obtenerCliente().rpc("enlace_de_clave", { p_codigo: codigo });
    if (error) throw new ErrorDeEnlace(motivoEnlace(error));
    const enlace = datosDe(data);
    const email = texto(enlace.email);
    if (!email) throw new ErrorDeEnlace("usado");
    if (enlace.vencido) throw new ErrorDeEnlace("vencido");
    return email;
  }

  async elegirClave(codigo: string, clave: string): Promise<void> {
    if (this.enlace?.codigo !== codigo) {
      const cliente = crearClienteAparte();
      const { error } = await cliente.auth.verifyOtp({ type: "recovery", token_hash: codigo });
      if (error) throw new ErrorDeEnlace(motivoEnlace(error));
      this.enlace = { codigo, cliente };
    }
    const { error } = await this.enlace.cliente.auth.updateUser({ password: clave });
    // Si eligió la misma que tenía, ya está guardada.
    if (error && error.code !== "same_password") throw new ErrorDeEnlace(motivoEnlace(error));
    await this.enlace.cliente.auth.signOut({ scope: "local" });
    this.enlace = null;
  }

  observarSesion(alCambiar: (sesion: Sesion | null) => void): () => void {
    // Supabase avisa también al renovar la sesión y al volver a la pestaña: acá interesa solo si cambió la cuenta.
    let avisada: string | null | undefined;
    const { data } = obtenerCliente().auth.onAuthStateChange((_evento, sesion) => {
      const uid = sesion?.user.id ?? null;
      if (uid === avisada) return;
      avisada = uid;
      if (!sesion) {
        alCambiar(null);
        return;
      }
      // Fuera del aviso: Supabase traba la sesión hasta que termina, y pedir el rol la necesita.
      setTimeout(() => {
        verificar(sesion).then(
          (nueva) => {
            if (avisada === uid) alCambiar(nueva);
          },
          (error) => {
            if (avisada !== uid) return;
            avisada = undefined;
            // Una cuenta dada de baja con la sesión abierta queda afuera la próxima vez que se verifica.
            if (error instanceof ErrorDeIngreso) cerrar().catch(() => {});
            alCambiar(null);
          },
        );
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }
}
