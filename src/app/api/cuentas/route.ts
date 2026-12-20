import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/datos/supabase/base";
import { clavePublica, urlSupabase } from "@/lib/datos/supabase/config";
import { esDeConexion } from "@/lib/datos/supabase/errores";
import type { MotivoErrorDePanel } from "@/lib/datos/repositorios";
import type { CuentaNueva } from "@/lib/dominio/cuentas";
import { esRolPersonal } from "@/lib/dominio/roles";

/** Estos clientes duran lo que el pedido: no guardan ninguna sesión. */
const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

const fallar = (estado: number, error: MotivoErrorDePanel) => Response.json({ error }, { status: estado });

/**
 * Crea una cuenta de cliente, del personal o de un comercial. Solo para administradores: lo decide la base, con la
 * sesión de quien pide. La cuenta nace sin una contraseña que alguien conozca; el navegador pide después el email
 * para elegirla. Corre en el servidor porque necesita la clave secreta, que pasa por encima de todos los permisos.
 */
export async function POST(request: Request) {
  const claveSecreta = process.env.SUPABASE_SECRET_KEY;
  if (!urlSupabase || !claveSecreta) return fallar(503, "altas-deshabilitadas");

  const sesion = request.headers.get("authorization");
  if (!sesion?.startsWith("Bearer ")) return fallar(401, "permiso");
  const comoUsuario = createClient<Database>(urlSupabase, clavePublica, { auth: SIN_SESION, global: { headers: { Authorization: sesion } } });
  const { data: rol, error: errorRol } = await comoUsuario.rpc("mi_rol");
  if (esDeConexion(errorRol)) return fallar(502, "conexion");
  if (errorRol || rol !== "administrador") return fallar(403, "permiso");

  const cuenta = leerCuenta(await request.json().catch(() => null));
  if (!cuenta) return fallar(400, "desconocido");

  const admin = createClient<Database>(urlSupabase, claveSecreta, { auth: SIN_SESION });
  const { data, error } = await admin.auth.admin.createUser({ email: cuenta.email, email_confirm: true });
  if (error) {
    if (esDeConexion(error)) return fallar(502, "conexion");
    if (error.code === "email_exists") return fallar(409, "email-en-uso");
    if (error.code === "validation_failed" || error.code === "email_address_invalid") return fallar(400, "email-invalido");
    console.error("No se pudo crear la cuenta:", error);
    return fallar(500, "desconocido");
  }

  const uid = data.user.id;
  const { error: errorPerfil } = await guardarPerfil(uid, cuenta);
  if (errorPerfil) {
    console.error("No se pudo guardar el perfil de la cuenta:", errorPerfil);
    // Sin perfil no entra a ningún lado y su email quedaría ocupado: se deshace el alta, que recién empezó.
    await admin.auth.admin.deleteUser(uid);
    return fallar(500, "desconocido");
  }
  return Response.json({ uid }, { status: 201 });

  function guardarPerfil(uid: string, cuenta: CuentaNueva) {
    const { email } = cuenta;
    switch (cuenta.tipo) {
      case "cliente":
        return admin.from("clientes").insert({ uid, email, empresa: cuenta.empresa });
      case "personal":
        return admin.from("personal").insert({ uid, email, rol: cuenta.rol });
      case "comercial":
        return admin.from("comerciales").insert({ uid, email, nombre: cuenta.nombre });
    }
  }
}

/** Lo que mandó el navegador, revisado; `null` si falta algo. El formato del email y los largos los revisa Supabase. */
function leerCuenta(valor: unknown): CuentaNueva | null {
  const { tipo, email, empresa, rol, nombre } = (valor && typeof valor === "object" ? valor : {}) as Record<string, unknown>;
  const lleno = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
  if (!lleno(email)) return null;
  if (tipo === "cliente" && lleno(empresa)) return { tipo, email, empresa };
  if (tipo === "personal" && esRolPersonal(rol)) return { tipo, email, rol };
  if (tipo === "comercial" && lleno(nombre)) return { tipo, email, nombre };
  return null;
}
