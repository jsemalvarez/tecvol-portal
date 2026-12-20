// Next.js reemplaza cada `process.env.NEXT_PUBLIC_*` en el build: hay que nombrarlas una por una.
export const urlSupabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
/** La clave pública (`sb_publishable_…`): va en el navegador. Lo que deja hacer lo deciden los permisos de la base. */
export const clavePublica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const supabaseConfigurado = Boolean(urlSupabase && clavePublica);
