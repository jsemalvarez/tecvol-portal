-- Datos de prueba de la base local: se cargan con `supabase db reset`, después de las migraciones. Una cuenta ficticia
-- por rol, las mismas de la demo (`src/lib/datos/local/autenticacion.ts`), y dos empresas para que el panel no
-- arranque vacío. Nunca va a stage ni a producción: `supabase db push` no lo incluye salvo que se lo pidan.

with cuentas (uid, email, clave) as (
  values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'administrador@prueba.tecvol.test', 'administrador-prueba'),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'jefe@prueba.tecvol.test', 'jefe-prueba'),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'cliente@prueba.tecvol.test', 'cliente-prueba'),
    ('00000000-0000-4000-8000-000000000004'::uuid, 'comercial@prueba.tecvol.test', 'comercial-prueba')
), usuarios as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at,
    -- Vacíos y no nulos: Supabase Auth no puede leer la cuenta si son nulos.
    confirmation_token, recovery_token, email_change, email_change_token_new
  )
  select '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', email,
    extensions.crypt(clave, extensions.gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}', '{}',
    now(), now(), '', '', '', ''
  from cuentas
  returning id, email
)
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
  now(), now(), now()
from usuarios;

insert into public.empresas (id, nombre) values
  ('cooperativa-prueba', 'Cooperativa Eléctrica de Prueba'),
  ('industrias-prueba', 'Industrias de Prueba S. A.');

insert into public.personal (uid, email, rol) values
  ('00000000-0000-4000-8000-000000000001', 'administrador@prueba.tecvol.test', 'administrador'),
  ('00000000-0000-4000-8000-000000000002', 'jefe@prueba.tecvol.test', 'jefe-taller');
insert into public.clientes (uid, email, empresa) values
  ('00000000-0000-4000-8000-000000000003', 'cliente@prueba.tecvol.test', 'cooperativa-prueba');
insert into public.comerciales (uid, nombre, email) values
  ('00000000-0000-4000-8000-000000000004', 'Comercial de Prueba', 'comercial@prueba.tecvol.test');
