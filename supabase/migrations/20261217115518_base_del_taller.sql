-- Base de datos del taller: reemplaza a Firestore y a sus reglas (`firestore.rules`).
--
-- Quién entra y a qué (los mismos permisos que `src/lib/dominio/roles.ts`: si cambia uno, cambia el otro):
--   - administrador y jefe-taller (`personal`): leen y escriben las tablas, cada uno lo suyo.
--   - cliente (`clientes`), comercial (`comerciales`) y quien consulta un código sin cuenta: no leen ninguna tabla.
--     Reciben solo lo que muestra su página, por `mi_portal()`, `mis_transformadores()` y `seguimiento_publico()`.
-- Las cuentas las da de alta el servidor con la clave secreta; el navegador no puede.
-- Nada se borra: nadie tiene permiso de `delete`. Las bajas son lógicas, con la fecha en `baja`.
--
-- Los permisos tienen tres capas: los `grant` dicen qué columnas puede tocar el navegador, las políticas qué filas y
-- para qué rol, y los disparadores cuidan lo que depende del valor anterior (quién cambia una baja o un comercial).

-- Lo que se cree en `public` no queda abierto solo: cada permiso se da a mano, al final.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- Funciones internas, fuera de la API.
create schema privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated, service_role;

-- Un número escrito a mano, para comparar. Igual que `normalizarNumero` en `src/lib/dominio/trafo.ts`.
create function privado.normalizar_numero(numero text) returns text
language sql immutable set search_path = ''
return regexp_replace(upper(numero), '[^0-9A-Z]', '', 'g');

-- Identificador de una empresa o de un transformador: 20 caracteres, como los que ya están en las direcciones.
create function privado.id_nuevo() returns text
language sql volatile set search_path = ''
return substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);

-- ---- Tablas ----

-- Empresas clientes del taller. Los datos de facturación son opcionales.
create table public.empresas (
  id text primary key default privado.id_nuevo(),
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 120),
  razon_social text check (btrim(razon_social) <> '' and length(razon_social) <= 160),
  cuit text check (cuit ~ '^[0-9]{11}$'),
  domicilio text check (btrim(domicilio) <> '' and length(domicilio) <= 200),
  telefonos text check (btrim(telefonos) <> '' and length(telefonos) <= 200),
  inicio_actividades date,
  creada timestamptz not null default now(),
  baja timestamptz
);

-- Cuentas del personal de Tecvol. El primer administrador se carga a mano.
create table public.personal (
  uid uuid primary key references auth.users (id),
  email text not null check (length(email) between 1 and 160),
  rol text not null check (rol in ('administrador', 'jefe-taller')),
  creada timestamptz not null default now(),
  baja timestamptz
);

-- Cuentas de clientes: cada una ve lo de su empresa.
create table public.clientes (
  uid uuid primary key references auth.users (id),
  email text not null check (length(email) between 1 and 160),
  empresa text not null references public.empresas (id),
  creada timestamptz not null default now(),
  baja timestamptz
);
create index clientes_empresa on public.clientes (empresa);

-- Perfiles comerciales: alguien de afuera de Tecvol que le consigue transformadores al taller.
create table public.comerciales (
  uid uuid primary key references auth.users (id),
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 120),
  email text not null check (length(email) between 1 and 160),
  creada timestamptz not null default now(),
  baja timestamptz
);

-- Cada transformador: la máquina, que pasa por el taller una o más veces. Es siempre de la misma empresa.
create table public.transformadores (
  id text primary key default privado.id_nuevo(),
  empresa text not null references public.empresas (id),
  -- N.º de trafo, el de fábrica, o uno temporal (`provisorio`).
  numero text not null check (btrim(numero) <> '' and length(numero) <= 60),
  provisorio boolean not null default false,
  -- N.º T: el interno que le pone la empresa. Puede cambiar: los de antes quedan en `cambios_t`.
  numero_t text check (btrim(numero_t) <> ''),
  -- Descripción pública, armada con la chapa.
  equipo text not null check (btrim(equipo) <> '' and length(equipo) <= 200),
  uso text check (uso in ('rural', 'distribucion')),
  -- La chapa (`Placa`): la planilla del taller todavía cambia, por eso va entera.
  placa jsonb check (jsonb_typeof(placa) = 'object'),
  -- Quién lo consiguió, si fue un comercial. Lo elige solo el administrador.
  comercial uuid references public.comerciales (uid),
  creado timestamptz not null default now(),
  baja timestamptz,
  -- Para que una orden no pueda quedar con una empresa distinta de la de su transformador.
  unique (id, empresa)
);
create index transformadores_empresa on public.transformadores (empresa);
create index transformadores_comercial on public.transformadores (comercial);

-- Los N.º T que tuvo antes un transformador y cuándo dejó de tenerlos. Los anota un disparador.
create table public.cambios_t (
  id bigint generated always as identity primary key,
  transformador text not null references public.transformadores (id),
  numero_t text not null,
  hasta timestamptz not null default now()
);
create index cambios_t_transformador on public.cambios_t (transformador);

-- Órdenes de trabajo. El código es también el del seguimiento público.
create table public.ordenes (
  codigo text primary key check (codigo ~ '^[0-9A-Z]{4,20}$'),
  empresa text not null references public.empresas (id),
  -- Vacío mientras falta asignarlo: hasta entonces la orden se ve solo en el panel.
  transformador text,
  estado text not null default 'ingresado'
    check (estado in ('ingresado', 'diagnostico', 'presupuesto', 'reparacion', 'ensayos', 'listo', 'entregado')),
  -- Cuándo empezó cada etapa. Una salteada queda vacía.
  etapa_ingresado timestamptz,
  etapa_diagnostico timestamptz,
  etapa_presupuesto timestamptz,
  etapa_reparacion timestamptz,
  etapa_ensayos timestamptz,
  etapa_listo timestamptz,
  etapa_entregado timestamptz,
  -- Último cambio del estado o de sus fechas.
  actualizado timestamptz not null default now(),
  -- Las cargadas antes de que el N.º de O.T. fuera obligatorio pueden no tenerlo.
  numero_orden text check (btrim(numero_orden) <> ''),
  numero_orden_temporal boolean not null default false,
  referencia text,
  motivo text,
  compromiso timestamptz,
  -- El N.º T que tenía el transformador al ingresar. No cambia si después se lo cambian.
  numero_t_ingreso text,
  creada timestamptz not null default now(),
  baja timestamptz,
  foreign key (transformador, empresa) references public.transformadores (id, empresa)
);
create index ordenes_empresa on public.ordenes (empresa);
create index ordenes_transformador on public.ordenes (transformador, empresa);

-- Los PDF de cada orden. El archivo está en el bucket `ordenes`, en `ruta`.
create table public.archivos (
  id uuid primary key default gen_random_uuid(),
  orden text not null references public.ordenes (codigo),
  nombre text not null check (nombre <> ''),
  ruta text not null unique,
  tamano bigint not null check (tamano >= 0),
  subido timestamptz not null default now(),
  -- Email de quien lo subió.
  por text not null default '',
  baja timestamptz,
  check (starts_with(ruta, orden || '/'))
);
create index archivos_orden on public.archivos (orden);

-- Lo que anota el taller en cada orden: el informe de diagnóstico, los datos del taller y el protocolo de ensayo
-- eléctrico. Las planillas cambian, así que cada una va entera, y siempre se reemplaza entera. Solo el personal.
create table public.informes (
  orden text primary key references public.ordenes (codigo),
  datos jsonb not null check (jsonb_typeof(datos) = 'object'),
  por text,
  actualizado timestamptz not null default now()
);

create table public.datos_taller (
  orden text primary key references public.ordenes (codigo),
  datos jsonb not null check (jsonb_typeof(datos) = 'object'),
  por text,
  actualizado timestamptz not null default now()
);

create table public.protocolos (
  orden text primary key references public.ordenes (codigo),
  celdas jsonb not null check (jsonb_typeof(celdas) = 'object'),
  posiciones smallint not null default 5 check (posiciones in (3, 5)),
  por text,
  actualizado timestamptz not null default now()
);

-- Días que puede llevar un equipo antes de que el panel avise. Una sola fila.
create table public.limites_avisos (
  id boolean primary key default true check (id),
  ingreso integer not null default 30 check (ingreso between 1 and 365),
  aprobacion integer not null default 15 check (aprobacion between 1 and 365)
);
insert into public.limites_avisos default values;

-- Consultas de clientes potenciales desde la página pública.
create table public.consultas (
  id uuid primary key default gen_random_uuid(),
  empresa text not null check (length(empresa) between 1 and 120),
  nombre text not null check (length(nombre) between 1 and 120),
  email text not null check (length(email) <= 160 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefono text check (length(telefono) between 1 and 40),
  localidad text check (length(localidad) between 1 and 120),
  equipo text check (length(equipo) between 1 and 200),
  descripcion text not null check (length(descripcion) between 1 and 2000),
  estado text not null default 'nueva',
  creada timestamptz not null default now()
);

-- ---- Quién es el que pide ----
-- Leen las cuentas con los permisos de la base (`security definer`): una política no puede consultar la misma tabla
-- que protege. En las políticas van entre paréntesis con `select`, así se evalúan una vez y no por cada fila.

create function privado.rol_del_personal() returns text
language sql stable security definer set search_path = ''
as $$ select p.rol from public.personal p where p.uid = (select auth.uid()) and p.baja is null $$;

create function privado.es_personal() returns boolean
language sql stable security definer set search_path = ''
as $$ select privado.rol_del_personal() is not null $$;

create function privado.es_administrador() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(privado.rol_del_personal() = 'administrador', false) $$;

-- La empresa de la cuenta de cliente activa que pide; `null` si no es una.
create function privado.empresa_del_cliente() returns text
language sql stable security definer set search_path = ''
as $$ select c.empresa from public.clientes c where c.uid = (select auth.uid()) and c.baja is null $$;

-- Si quien pide puede abrir un PDF del bucket: el personal todos; el cliente, los activos de las órdenes de su empresa
-- que ve en el portal.
create function privado.puede_abrir_archivo(p_ruta text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select privado.es_personal() or exists (
    select 1
    from public.archivos a
    join public.ordenes o on o.codigo = a.orden
    where a.ruta = p_ruta
      and a.baja is null
      and o.baja is null
      and o.transformador is not null
      and o.empresa = privado.empresa_del_cliente()
  )
$$;

-- ---- Disparadores ----
-- `auth.uid()` es `null` cuando escribe el servidor con la clave secreta o se corre SQL a mano (la importación): ahí
-- no se controla el rol ni se pisa quién y cuándo.

create function privado.al_cambiar_orden() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.baja is distinct from old.baja and auth.uid() is not null and not privado.es_administrador() then
    raise exception 'Solo el administrador da de baja una O.T. o la reactiva' using errcode = '42501';
  end if;
  -- Al recibir su transformador, la orden toma su empresa y el N.º T que tiene en ese momento.
  if new.transformador is distinct from old.transformador and new.transformador is not null then
    select t.empresa, t.numero_t into new.empresa, new.numero_t_ingreso
    from public.transformadores t where t.id = new.transformador;
  end if;
  if (new.estado, new.transformador, new.etapa_ingresado, new.etapa_diagnostico, new.etapa_presupuesto,
      new.etapa_reparacion, new.etapa_ensayos, new.etapa_listo, new.etapa_entregado)
    is distinct from
     (old.estado, old.transformador, old.etapa_ingresado, old.etapa_diagnostico, old.etapa_presupuesto,
      old.etapa_reparacion, old.etapa_ensayos, old.etapa_listo, old.etapa_entregado)
  then
    new.actualizado := now();
  end if;
  return new;
end $$;

create trigger al_cambiar before update on public.ordenes
for each row execute function privado.al_cambiar_orden();

create function privado.al_cambiar_transformador() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.comercial is distinct from old.comercial and auth.uid() is not null and not privado.es_administrador() then
    raise exception 'Solo el administrador elige el comercial' using errcode = '42501';
  end if;
  -- Igual que `conCambioDeT`: si tenía un N.º T y ahora es otro (o ninguno), el de antes queda anotado.
  if privado.normalizar_numero(old.numero_t) is distinct from privado.normalizar_numero(new.numero_t)
    and old.numero_t is not null
  then
    insert into public.cambios_t (transformador, numero_t) values (old.id, old.numero_t);
  end if;
  return new;
end $$;

create trigger al_cambiar before update on public.transformadores
for each row execute function privado.al_cambiar_transformador();

-- Quién guardó y cuándo: lo pone la base con la sesión, no el navegador.
create function privado.firmar() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.por := coalesce(auth.jwt() ->> 'email', '');
    new.actualizado := now();
  end if;
  return new;
end $$;

create trigger firmar before insert or update on public.informes
for each row execute function privado.firmar();
create trigger firmar before insert or update on public.datos_taller
for each row execute function privado.firmar();
create trigger firmar before insert or update on public.protocolos
for each row execute function privado.firmar();

create function privado.firmar_archivo() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.por := coalesce(auth.jwt() ->> 'email', '');
    new.subido := now();
  end if;
  return new;
end $$;

create trigger firmar before insert on public.archivos
for each row execute function privado.firmar_archivo();

-- ---- Lo que ve quien no es del taller ----

-- Los datos públicos de una orden (`SeguimientoPublico`): nada de la empresa ni de la orden.
create function privado.seguimiento(o public.ordenes, p_equipo text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'codigo', o.codigo,
    'estado', o.estado,
    'equipo', p_equipo,
    'etapas', jsonb_strip_nulls(jsonb_build_object(
      'ingresado', o.etapa_ingresado,
      'diagnostico', o.etapa_diagnostico,
      'presupuesto', o.etapa_presupuesto,
      'reparacion', o.etapa_reparacion,
      'ensayos', o.etapa_ensayos,
      'listo', o.etapa_listo,
      'entregado', o.etapa_entregado
    )),
    'actualizado', o.actualizado
  )
$$;

-- La consulta pública: una orden por su código exacto. `null` si no existe, está dada de baja o no tiene transformador.
create function public.seguimiento_publico(p_codigo text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select privado.seguimiento(o, t.equipo)
  from public.ordenes o
  join public.transformadores t on t.id = o.transformador
  where o.codigo = p_codigo and o.baja is null
$$;

-- El portal de la empresa de quien pide (`PortalCliente`); `null` si no es una cuenta de cliente activa.
create function public.mi_portal() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'empresa', e.nombre,
    'equipos', coalesce((
      select jsonb_agg(
        privado.seguimiento(o, t.equipo) || jsonb_strip_nulls(jsonb_build_object(
          'referencia', o.referencia,
          'serie', t.numero,
          'archivos', (
            select jsonb_agg(
              jsonb_build_object('id', a.id, 'nombre', a.nombre, 'ruta', a.ruta, 'tamano', a.tamano, 'subido', a.subido)
              order by a.subido desc
            )
            from public.archivos a
            where a.orden = o.codigo and a.baja is null
          )
        ))
        order by o.etapa_ingresado desc nulls last, o.codigo
      )
      from public.ordenes o
      join public.transformadores t on t.id = o.transformador
      where o.empresa = e.id and o.baja is null
    ), '[]'::jsonb)
  )
  from public.empresas e
  where e.id = privado.empresa_del_cliente()
$$;

-- La lista del comercial que pide (`PortalComercial`): los transformadores que consiguió, con el nombre de la empresa y
-- el seguimiento de cada O.T. `null` si no tiene un perfil activo.
create function public.mis_transformadores() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'nombre', c.nombre,
    'trafos', coalesce((
      select jsonb_agg(
        jsonb_strip_nulls(jsonb_build_object(
          'id', t.id,
          'numero', t.numero,
          'provisorio', nullif(t.provisorio, false),
          'numeroT', t.numero_t,
          'empresa', e.nombre,
          'equipo', t.equipo
        )) || jsonb_build_object('ordenes', coalesce((
          select jsonb_agg(
            privado.seguimiento(o, t.equipo)
            order by o.etapa_ingresado desc nulls last, (o.estado = 'entregado'), o.codigo
          )
          from public.ordenes o
          where o.transformador = t.id and o.baja is null
        ), '[]'::jsonb))
        order by t.numero, t.id
      )
      from public.transformadores t
      join public.empresas e on e.id = t.empresa
      where t.comercial = c.uid and t.baja is null
    ), '[]'::jsonb)
  )
  from public.comerciales c
  where c.uid = (select auth.uid()) and c.baja is null
$$;

-- Con qué entra quien inició sesión: su rol, o `deshabilitada` si lo dieron de baja. Una cuenta sin ningún perfil entra
-- como cliente y el portal le avisa que no tiene empresa.
create function public.mi_rol() returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select case when p.baja is null then p.rol else 'deshabilitada' end from public.personal p where p.uid = (select auth.uid())),
    (select case when c.baja is null then 'comercial' else 'deshabilitada' end from public.comerciales c where c.uid = (select auth.uid())),
    (select case when c.baja is null then 'cliente' else 'deshabilitada' end from public.clientes c where c.uid = (select auth.uid())),
    'cliente'
  )
  where (select auth.uid()) is not null
$$;

-- ---- Del panel ----

-- Da de alta un transformador y se lo asigna a una orden, las dos cosas o ninguna. Corre con los permisos de quien
-- pide. Para asignar uno que ya existe alcanza con cambiar `ordenes.transformador`.
create function public.asignar_transformador_nuevo(
  p_orden text,
  p_empresa text,
  p_numero text,
  p_provisorio boolean,
  p_numero_t text,
  p_equipo text,
  p_uso text,
  p_placa jsonb
) returns public.transformadores
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  nuevo public.transformadores;
begin
  insert into public.transformadores (empresa, numero, provisorio, numero_t, equipo, uso, placa)
  values (p_empresa, p_numero, coalesce(p_provisorio, false), p_numero_t, p_equipo, p_uso, p_placa)
  returning * into nuevo;
  update public.ordenes set transformador = nuevo.id where codigo = p_orden and transformador is null;
  if not found then
    raise exception 'La orden % no existe o ya tiene transformador', p_orden using errcode = 'P0002';
  end if;
  return nuevo;
end $$;

-- ---- Políticas: qué filas, para quién ----

alter table public.empresas enable row level security;
alter table public.personal enable row level security;
alter table public.clientes enable row level security;
alter table public.comerciales enable row level security;
alter table public.transformadores enable row level security;
alter table public.cambios_t enable row level security;
alter table public.ordenes enable row level security;
alter table public.archivos enable row level security;
alter table public.informes enable row level security;
alter table public.datos_taller enable row level security;
alter table public.protocolos enable row level security;
alter table public.limites_avisos enable row level security;
alter table public.consultas enable row level security;

-- El jefe de taller crea empresas con solo el nombre; los datos de facturación son del administrador, el único que
-- después las cambia o las da de baja.
create policy "el personal lee" on public.empresas for select to authenticated using ((select privado.es_personal()));
create policy "el personal crea; el jefe, solo con el nombre" on public.empresas for insert to authenticated
with check (
  (select privado.es_administrador())
  or (
    (select privado.es_personal())
    and razon_social is null and cuit is null and domicilio is null and telefonos is null and inicio_actividades is null
  )
);
create policy "el administrador cambia" on public.empresas for update to authenticated
using ((select privado.es_administrador())) with check ((select privado.es_administrador()));

-- Las cuentas son del administrador. No cambia la suya, para no quedarse sin acceso por error.
create policy "el administrador lee" on public.personal for select to authenticated using ((select privado.es_administrador()));
create policy "el administrador cambia las demás" on public.personal for update to authenticated
using ((select privado.es_administrador()) and uid <> (select auth.uid()))
with check ((select privado.es_administrador()) and uid <> (select auth.uid()));

create policy "el administrador lee" on public.clientes for select to authenticated using ((select privado.es_administrador()));
create policy "el administrador cambia" on public.clientes for update to authenticated
using ((select privado.es_administrador())) with check ((select privado.es_administrador()));

create policy "el administrador lee" on public.comerciales for select to authenticated using ((select privado.es_administrador()));
create policy "el administrador cambia" on public.comerciales for update to authenticated
using ((select privado.es_administrador())) with check ((select privado.es_administrador()));

-- Los trabajos son de los dos roles. La baja de una O.T. y el comercial los cuidan los disparadores.
create policy "el personal lee" on public.transformadores for select to authenticated using ((select privado.es_personal()));
create policy "el personal crea" on public.transformadores for insert to authenticated with check ((select privado.es_personal()));
create policy "el personal cambia" on public.transformadores for update to authenticated
using ((select privado.es_personal())) with check ((select privado.es_personal()));

create policy "el personal lee" on public.cambios_t for select to authenticated using ((select privado.es_personal()));

create policy "el personal lee" on public.ordenes for select to authenticated using ((select privado.es_personal()));
create policy "el personal crea" on public.ordenes for insert to authenticated with check ((select privado.es_personal()));
create policy "el personal cambia" on public.ordenes for update to authenticated
using ((select privado.es_personal())) with check ((select privado.es_personal()));

create policy "el personal lee" on public.archivos for select to authenticated using ((select privado.es_personal()));
create policy "el personal crea" on public.archivos for insert to authenticated with check ((select privado.es_personal()));
create policy "el personal cambia" on public.archivos for update to authenticated
using ((select privado.es_personal())) with check ((select privado.es_personal()));

create policy "el personal lee" on public.informes for select to authenticated using ((select privado.es_personal()));
create policy "el personal crea" on public.informes for insert to authenticated with check ((select privado.es_personal()));
create policy "el personal cambia" on public.informes for update to authenticated
using ((select privado.es_personal())) with check ((select privado.es_personal()));

create policy "el personal lee" on public.datos_taller for select to authenticated using ((select privado.es_personal()));
create policy "el personal crea" on public.datos_taller for insert to authenticated with check ((select privado.es_personal()));
create policy "el personal cambia" on public.datos_taller for update to authenticated
using ((select privado.es_personal())) with check ((select privado.es_personal()));

create policy "el personal lee" on public.protocolos for select to authenticated using ((select privado.es_personal()));
create policy "el personal crea" on public.protocolos for insert to authenticated with check ((select privado.es_personal()));
create policy "el personal cambia" on public.protocolos for update to authenticated
using ((select privado.es_personal())) with check ((select privado.es_personal()));

create policy "el personal lee" on public.limites_avisos for select to authenticated using ((select privado.es_personal()));
create policy "el administrador cambia" on public.limites_avisos for update to authenticated
using ((select privado.es_administrador())) with check ((select privado.es_administrador()));

create policy "cualquiera consulta" on public.consultas for insert to anon, authenticated with check (estado = 'nueva');
create policy "el personal lee" on public.consultas for select to authenticated using ((select privado.es_personal()));
create policy "el personal cambia" on public.consultas for update to authenticated
using ((select privado.es_personal())) with check ((select privado.es_personal()));

-- Los PDF (bucket `ordenes`): el personal sube a la carpeta de una orden que existe. No se pisan ni se borran.
create policy "ordenes: el personal sube" on storage.objects for insert to authenticated
with check (
  bucket_id = 'ordenes'
  and (select privado.es_personal())
  and exists (select 1 from public.ordenes o where o.codigo = (storage.foldername(name))[1])
);
create policy "ordenes: abre quien puede" on storage.objects for select to authenticated
using (bucket_id = 'ordenes' and privado.puede_abrir_archivo(name));

-- ---- Permisos: qué columnas ----
-- Lo que no está acá lo pone la base: fechas de alta, firmas, N.º T de ingreso y los N.º T de antes.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema privado from public, anon, authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema privado to service_role;

grant select on
  public.empresas, public.personal, public.clientes, public.comerciales, public.transformadores, public.cambios_t,
  public.ordenes, public.archivos, public.informes, public.datos_taller, public.protocolos, public.limites_avisos,
  public.consultas
to authenticated;

grant insert (nombre, razon_social, cuit, domicilio, telefonos, inicio_actividades),
  update (nombre, razon_social, cuit, domicilio, telefonos, inicio_actividades, baja)
on public.empresas to authenticated;
grant update (rol, baja) on public.personal to authenticated;
grant update (empresa, baja) on public.clientes to authenticated;
grant update (nombre, baja) on public.comerciales to authenticated;
grant insert (empresa, numero, provisorio, numero_t, equipo, uso, placa),
  update (numero, provisorio, numero_t, equipo, uso, placa, comercial, baja)
on public.transformadores to authenticated;
grant insert (codigo, empresa, etapa_ingresado, numero_orden, numero_orden_temporal, referencia, motivo, compromiso),
  update (
    empresa, transformador, estado, etapa_ingresado, etapa_diagnostico, etapa_presupuesto, etapa_reparacion,
    etapa_ensayos, etapa_listo, etapa_entregado, numero_orden, numero_orden_temporal, referencia, motivo, compromiso, baja
  )
on public.ordenes to authenticated;
grant insert (id, orden, nombre, ruta, tamano), update (baja) on public.archivos to authenticated;
grant insert (orden, datos), update (orden, datos) on public.informes to authenticated;
grant insert (orden, datos), update (orden, datos) on public.datos_taller to authenticated;
grant insert (orden, celdas, posiciones), update (orden, celdas, posiciones) on public.protocolos to authenticated;
grant update (ingreso, aprobacion) on public.limites_avisos to authenticated;
grant insert (empresa, nombre, email, telefono, localidad, equipo, descripcion) on public.consultas to anon, authenticated;
grant update (estado) on public.consultas to authenticated;

grant execute on function privado.es_personal(), privado.es_administrador(), privado.puede_abrir_archivo(text) to authenticated;
-- Valores por defecto de las tablas: corren con los permisos de quien inserta.
grant execute on function privado.id_nuevo() to authenticated;
grant execute on function public.seguimiento_publico(text) to anon, authenticated;
grant execute on function public.mi_portal(), public.mis_transformadores(), public.mi_rol() to authenticated;
grant execute on function public.asignar_transformador_nuevo(text, text, text, boolean, text, text, text, jsonb) to authenticated;
