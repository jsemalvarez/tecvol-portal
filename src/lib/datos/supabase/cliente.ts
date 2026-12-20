import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./base";
import { clavePublica, urlSupabase } from "./config";

export type Cliente = SupabaseClient<Database>;

let cliente: Cliente | null = null;

/** El cliente del navegador: guarda la sesión y la usa en cada pedido. Sin sesión, pide como cualquiera de afuera. */
export function obtenerCliente(): Cliente {
  // La sesión no llega nunca en la dirección: el enlace del email trae un código que canjea `/ingresar/clave`.
  cliente ??= createClient<Database>(urlSupabase, clavePublica, { auth: { detectSessionInUrl: false } });
  return cliente;
}

/**
 * Otro cliente, con la sesión solo en memoria: para elegir la contraseña con el enlace del email sin cambiar la
 * sesión que haya abierta en el navegador.
 */
export function crearClienteAparte(): Cliente {
  return createClient<Database>(urlSupabase, clavePublica, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "tecvol-enlace" },
  });
}
