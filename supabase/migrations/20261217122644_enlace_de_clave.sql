-- De quién es un enlace para elegir la contraseña y si ya venció, sin gastarlo: el de Supabase sirve una sola vez, y así
-- abrir el email dos veces no lo inutiliza (se gasta al guardar la contraseña). `null` si no existe: ya se usó o lo
-- reemplazó uno más nuevo. No da nada a quien no tiene el enlace, que de todos modos ya sirve para entrar a la cuenta.
--
-- Lee las tablas internas de Supabase Auth: si una versión nueva las cambia, hay que revisar esta función.
create function public.enlace_de_clave(p_codigo text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'email', u.email,
    'vencido', coalesce(t.expires_at, u.recovery_sent_at + interval '1 hour') <= now()
  )
  from auth.one_time_tokens t
  join auth.users u on u.id = t.user_id
  where t.token_type = 'recovery_token' and p_codigo in (t.token_hash, t.link_token_hash)
  limit 1
$$;

revoke all on function public.enlace_de_clave(text) from public, anon, authenticated;
grant execute on function public.enlace_de_clave(text) to anon, authenticated, service_role;
