-- Prueba los permisos de cada rol contra la base de verdad, sin dejar nada: todo corre en un bloque que termina siempre
-- con un error a propósito, así se deshace. El mensaje dice cuántas pruebas salieron bien y cuáles no.
-- Se corre en el editor SQL del proyecto de stage. Necesita las migraciones aplicadas y el bucket `ordenes`.
do $prueba$
declare
  admin_ uuid := gen_random_uuid();
  jefe uuid := gen_random_uuid();
  jefe_baja uuid := gen_random_uuid();
  cliente_a uuid := gen_random_uuid();
  cliente_b uuid := gen_random_uuid();
  cliente_baja uuid := gen_random_uuid();
  comercial uuid := gen_random_uuid();
  suelta uuid := gen_random_uuid();
  yo name := current_user;
  p record;
  obtenido text;
  filas bigint;
  bien int := 0;
  mal text := '';
begin
  insert into auth.users (id, email) values
    (admin_, 'admin@p.test'), (jefe, 'jefe@p.test'), (jefe_baja, 'jefe-baja@p.test'), (cliente_a, 'a@p.test'),
    (cliente_b, 'b@p.test'), (cliente_baja, 'a-baja@p.test'), (comercial, 'comercial@p.test'), (suelta, 'suelta@p.test');
  insert into public.empresas (id, nombre, cuit) values ('pea', 'Empresa A', '30545744569'), ('peb', 'Empresa B', null), ('pec', 'Empresa C', null);
  insert into public.personal (uid, email, rol, baja) values
    (admin_, 'admin@p.test', 'administrador', null), (jefe, 'jefe@p.test', 'jefe-taller', null),
    (jefe_baja, 'jefe-baja@p.test', 'jefe-taller', now());
  insert into public.clientes (uid, email, empresa, baja) values
    (cliente_a, 'a@p.test', 'pea', null), (cliente_b, 'b@p.test', 'peb', null), (cliente_baja, 'a-baja@p.test', 'pea', now());
  insert into public.comerciales (uid, nombre, email) values (comercial, 'Comercial', 'comercial@p.test');
  insert into public.transformadores (id, empresa, numero, provisorio, numero_t, equipo) values
    ('pta', 'pea', '1001', false, 'T-1', 'Transformador A'), ('ptb', 'peb', '2001', false, null, 'Transformador B'),
    ('ptc', 'pec', 'NT-0001', true, null, 'Transformador temporal');
  insert into public.ordenes (codigo, empresa, transformador, estado, etapa_ingresado, etapa_reparacion, referencia, motivo, baja) values
    ('PAAA2222', 'pea', 'pta', 'reparacion', now() - interval '9 days', now(), 'Subestación', 'Pierde aceite', null),
    ('PAAA3333', 'pea', null, 'ingresado', now(), null, null, null, null),
    ('PAAA4444', 'pea', 'pta', 'ingresado', now(), null, null, null, now()),
    ('PBBB2222', 'peb', 'ptb', 'ingresado', now(), null, null, null, null),
    ('PCCC4444', 'pec', 'ptc', 'ingresado', now(), null, null, null, null);
  insert into public.archivos (orden, nombre, ruta, tamano, por, baja) values
    ('PAAA2222', 'uno.pdf', 'PAAA2222/1/uno.pdf', 10, 'jefe@p.test', null),
    ('PAAA2222', 'mal.pdf', 'PAAA2222/2/mal.pdf', 10, 'jefe@p.test', now()),
    ('PBBB2222', 'b.pdf', 'PBBB2222/1/b.pdf', 10, 'jefe@p.test', null);
  insert into storage.objects (bucket_id, name) values
    ('ordenes', 'PAAA2222/1/uno.pdf'), ('ordenes', 'PAAA2222/2/mal.pdf'), ('ordenes', 'PBBB2222/1/b.pdf');

  -- Cada prueba: quién, qué se prueba, el pedido y lo que tiene que dar. Un `select` da su valor; lo demás, cuántas
  -- filas tocó. Un error da su código: 42501 es sin permiso, 23514 un dato que no vale, 23503 una referencia rota.
  for p in
    select * from (values
      -- Sin cuenta.
      (null::uuid, 'anon no lee empresas', $q$select count(*) from public.empresas$q$, '42501'),
      (null, 'anon no lee ordenes', $q$select count(*) from public.ordenes$q$, '42501'),
      (null, 'anon no lee consultas', $q$select count(*) from public.consultas$q$, '42501'),
      (null, 'anon no lee personal', $q$select count(*) from public.personal$q$, '42501'),
      (null, 'anon no crea empresas', $q$insert into public.empresas (nombre) values ('x')$q$, '42501'),
      (null, 'consulta pública: estado', $q$select public.seguimiento_publico('PAAA2222') ->> 'estado'$q$, 'reparacion'),
      (null, 'consulta pública: solo lo público', $q$select string_agg(k, ',' order by k) from jsonb_object_keys(public.seguimiento_publico('PAAA2222')) k$q$, 'actualizado,codigo,equipo,estado,etapas,numeroT,serie'),
      (null, 'consulta pública: N.º de trafo', $q$select public.seguimiento_publico('PAAA2222') ->> 'serie'$q$, '1001'),
      (null, 'consulta pública: N.º T', $q$select public.seguimiento_publico('PAAA2222') ->> 'numeroT'$q$, 'T-1'),
      (null, 'consulta pública: sin N.º T', $q$select string_agg(k, ',' order by k) from jsonb_object_keys(public.seguimiento_publico('PBBB2222')) k$q$, 'actualizado,codigo,equipo,estado,etapas,serie'),
      (null, 'consulta pública: N.º de trafo temporal no', $q$select string_agg(k, ',' order by k) from jsonb_object_keys(public.seguimiento_publico('PCCC4444')) k$q$, 'actualizado,codigo,equipo,estado,etapas'),
      (null, 'consulta pública: etapas con fecha', $q$select string_agg(k, ',' order by k) from jsonb_object_keys(public.seguimiento_publico('PAAA2222') -> 'etapas') k$q$, 'ingresado,reparacion'),
      (null, 'consulta pública: sin transformador', $q$select public.seguimiento_publico('PAAA3333')$q$, null),
      (null, 'consulta pública: dada de baja', $q$select public.seguimiento_publico('PAAA4444')$q$, null),
      (null, 'consulta pública: no existe', $q$select public.seguimiento_publico('PZZZ9999')$q$, null),
      (null, 'anon no tiene portal', $q$select public.mi_portal()$q$, '42501'),
      (null, 'anon no tiene lista de comercial', $q$select public.mis_transformadores()$q$, '42501'),
      (null, 'anon manda una consulta', $q$insert into public.consultas (empresa, nombre, email, descripcion) values ('E', 'N', 'n@e.com', 'D')$q$, '1'),
      (null, 'anon no elige el estado de la consulta', $q$insert into public.consultas (empresa, nombre, email, descripcion, estado) values ('E', 'N', 'n@e.com', 'D', 'vista')$q$, '42501'),
      (null, 'consulta con email mal escrito', $q$insert into public.consultas (empresa, nombre, email, descripcion) values ('E', 'N', 'n@e', 'D')$q$, '23514'),
      (null, 'anon no ve PDF', $q$select count(*) from storage.objects where bucket_id = 'ordenes'$q$, '0'),
      -- Cliente.
      (cliente_a, 'rol del cliente', $q$select public.mi_rol()$q$, 'cliente'),
      (cliente_a, 'cliente no lee tablas', $q$select (select count(*) from public.empresas) + (select count(*) from public.ordenes) + (select count(*) from public.transformadores) + (select count(*) from public.archivos) + (select count(*) from public.personal) + (select count(*) from public.clientes) + (select count(*) from public.comerciales) + (select count(*) from public.informes) + (select count(*) from public.datos_taller) + (select count(*) from public.protocolos) + (select count(*) from public.cambios_t) + (select count(*) from public.limites_avisos) + (select count(*) from public.consultas)$q$, '0'),
      (cliente_a, 'portal: su empresa', $q$select public.mi_portal() ->> 'empresa'$q$, 'Empresa A'),
      (cliente_a, 'portal: solo sus órdenes visibles', $q$select string_agg(e ->> 'codigo', ',') from jsonb_array_elements(public.mi_portal() -> 'equipos') e$q$, 'PAAA2222'),
      (cliente_a, 'portal: solo los PDF activos', $q$select string_agg(a ->> 'nombre', ',') from jsonb_array_elements(public.mi_portal() -> 'equipos' -> 0 -> 'archivos') a$q$, 'uno.pdf'),
      (cliente_a, 'portal: sin datos internos', $q$select (public.mi_portal() -> 'equipos' -> 0) ?| array['motivo', 'numero_orden', 'compromiso']$q$, 'false'),
      (cliente_a, 'cliente abre solo sus PDF activos', $q$select string_agg(name, ',') from storage.objects where bucket_id = 'ordenes'$q$, 'PAAA2222/1/uno.pdf'),
      (cliente_a, 'cliente no sube PDF', $q$insert into storage.objects (bucket_id, name) values ('ordenes', 'PAAA2222/9/x.pdf')$q$, '42501'),
      (cliente_a, 'cliente no cambia órdenes', $q$update public.ordenes set estado = 'listo'$q$, '0'),
      (cliente_a, 'cliente no crea órdenes', $q$insert into public.ordenes (codigo, empresa) values ('PCCC2222', 'pea')$q$, '42501'),
      (cliente_a, 'cliente no se cambia de empresa', $q$update public.clientes set empresa = 'peb'$q$, '0'),
      (cliente_a, 'cliente no se hace personal', $q$insert into public.personal (uid, email, rol) values (auth.uid(), 'a@p.test', 'administrador')$q$, '42501'),
      (cliente_a, 'cliente no tiene lista de comercial', $q$select public.mis_transformadores()$q$, null),
      (cliente_b, 'portal de la otra empresa', $q$select string_agg(e ->> 'codigo', ',') from jsonb_array_elements(public.mi_portal() -> 'equipos') e$q$, 'PBBB2222'),
      (cliente_baja, 'cliente de baja: rol', $q$select public.mi_rol()$q$, 'deshabilitada'),
      (cliente_baja, 'cliente de baja: sin portal', $q$select public.mi_portal()$q$, null),
      (cliente_baja, 'cliente de baja: sin PDF', $q$select count(*) from storage.objects where bucket_id = 'ordenes'$q$, '0'),
      (suelta, 'cuenta sin perfil: rol', $q$select public.mi_rol()$q$, 'cliente'),
      (suelta, 'cuenta sin perfil: sin portal', $q$select public.mi_portal()$q$, null),
      -- Jefe de taller.
      (jefe, 'rol del jefe', $q$select public.mi_rol()$q$, 'jefe-taller'),
      (jefe, 'jefe lee las órdenes', $q$select count(*) from public.ordenes where codigo like 'P___2222' or codigo in ('PAAA3333', 'PAAA4444')$q$, '4'),
      (jefe, 'jefe no lee las cuentas', $q$select (select count(*) from public.personal) + (select count(*) from public.clientes) + (select count(*) from public.comerciales)$q$, '0'),
      (jefe, 'jefe crea empresa con el nombre', $q$insert into public.empresas (nombre) values ('Nueva')$q$, '1'),
      (jefe, 'jefe no carga facturación', $q$insert into public.empresas (nombre, cuit) values ('Nueva 2', '30545744569')$q$, '42501'),
      (jefe, 'jefe no cambia empresas', $q$update public.empresas set nombre = 'Otro' where id = 'pea'$q$, '0'),
      (jefe, 'jefe crea una orden', $q$insert into public.ordenes (codigo, empresa, etapa_ingresado, numero_orden) values ('PCCC2222', 'peb', now(), '4512')$q$, '1'),
      (jefe, 'jefe no crea una orden dada de baja', $q$insert into public.ordenes (codigo, empresa, baja) values ('PCCC3333', 'pea', now())$q$, '42501'),
      (jefe, 'jefe cambia el estado', $q$update public.ordenes set estado = 'ensayos', etapa_ensayos = now() where codigo = 'PAAA2222'$q$, '1'),
      (jefe, 'jefe no da de baja una O.T.', $q$update public.ordenes set baja = now() where codigo = 'PAAA2222'$q$, '42501'),
      (jefe, 'jefe no reactiva una O.T.', $q$update public.ordenes set baja = null where codigo = 'PAAA4444'$q$, '42501'),
      (jefe, 'la orden no cambia de empresa con transformador', $q$update public.ordenes set empresa = 'peb' where codigo = 'PAAA2222'$q$, '23503'),
      (jefe, 'jefe asigna un transformador existente', $q$update public.ordenes set transformador = 'pta' where codigo = 'PCCC2222'$q$, '1'),
      (jefe, 'la orden toma la empresa y el N.º T', $q$select empresa || ' ' || numero_t_ingreso from public.ordenes where codigo = 'PCCC2222'$q$, 'pea T-1'),
      (jefe, 'jefe asigna uno nuevo', $q$select (public.asignar_transformador_nuevo('PAAA3333', 'pea', '3003', false, 'T-3', 'Transformador C', 'rural', '{"potencia": 315}')).numero$q$, '3003'),
      (jefe, 'la orden quedó con el nuevo', $q$select t.numero || ' ' || o.numero_t_ingreso from public.ordenes o join public.transformadores t on t.id = o.transformador where o.codigo = 'PAAA3333'$q$, '3003 T-3'),
      (jefe, 'no se asigna dos veces', $q$select (public.asignar_transformador_nuevo('PAAA3333', 'pea', '4004', false, null, 'Transformador D', null, null)).numero$q$, 'P0002'),
      (jefe, 'y no queda uno suelto', $q$select count(*) from public.transformadores where numero = '4004'$q$, '0'),
      (jefe, 'mismo N.º T escrito distinto', $q$update public.transformadores set numero_t = 't 1' where id = 'pta'$q$, '1'),
      (jefe, 'no se anota como cambio', $q$select count(*) from public.cambios_t where transformador = 'pta'$q$, '0'),
      (jefe, 'cambia el N.º T', $q$update public.transformadores set numero_t = 'T-9' where id = 'pta'$q$, '1'),
      (jefe, 'queda anotado el de antes', $q$select string_agg(numero_t, ',') from public.cambios_t where transformador = 'pta'$q$, 't 1'),
      (jefe, 'el N.º T de ingreso no cambia', $q$select numero_t_ingreso from public.ordenes where codigo = 'PCCC2222'$q$, 'T-1'),
      (jefe, 'jefe no elige el comercial', format($q$update public.transformadores set comercial = %L where id = 'pta'$q$, comercial), '42501'),
      (jefe, 'jefe da de baja un transformador', $q$update public.transformadores set baja = now() where id = 'ptb'$q$, '1'),
      (jefe, 'jefe guarda un informe', $q$insert into public.informes (orden, datos) values ('PAAA2222', '{"relacion": []}') on conflict (orden) do update set datos = excluded.datos$q$, '1'),
      (jefe, 'y lo vuelve a guardar', $q$insert into public.informes (orden, datos) values ('PAAA2222', '{}') on conflict (orden) do update set datos = excluded.datos$q$, '1'),
      (jefe, 'el informe queda firmado', $q$select por from public.informes where orden = 'PAAA2222'$q$, 'jefe@p.test'),
      (jefe, 'no se firma por otro', $q$update public.informes set por = 'otro@p.test' where orden = 'PAAA2222'$q$, '42501'),
      (jefe, 'protocolo con posiciones que no existen', $q$insert into public.protocolos (orden, celdas, posiciones) values ('PAAA2222', '{}', 4)$q$, '23514'),
      (jefe, 'jefe sube un PDF', $q$insert into storage.objects (bucket_id, name) values ('ordenes', 'PAAA2222/3/x.pdf')$q$, '1'),
      (jefe, 'no a una orden que no existe', $q$insert into storage.objects (bucket_id, name) values ('ordenes', 'PZZZ9999/3/x.pdf')$q$, '42501'),
      (jefe, 'jefe anota el PDF', $q$insert into public.archivos (orden, nombre, ruta, tamano) values ('PAAA2222', 'x.pdf', 'PAAA2222/3/x.pdf', 10)$q$, '1'),
      (jefe, 'no con la ruta de otra orden', $q$insert into public.archivos (orden, nombre, ruta, tamano) values ('PAAA2222', 'x.pdf', 'PBBB2222/3/x.pdf', 10)$q$, '23514'),
      (jefe, 'jefe da de baja un PDF', $q$update public.archivos set baja = now() where ruta = 'PAAA2222/3/x.pdf'$q$, '1'),
      (jefe, 'jefe no cambia los límites', $q$update public.limites_avisos set ingreso = 20$q$, '0'),
      (jefe, 'jefe no borra', $q$delete from public.ordenes where codigo = 'PCCC2222'$q$, '42501'),
      (jefe_baja, 'jefe de baja: rol', $q$select public.mi_rol()$q$, 'deshabilitada'),
      (jefe_baja, 'jefe de baja: no lee', $q$select count(*) from public.ordenes$q$, '0'),
      (jefe_baja, 'jefe de baja: no crea', $q$insert into public.empresas (nombre) values ('x')$q$, '42501'),
      -- Administrador.
      (admin_, 'rol del administrador', $q$select public.mi_rol()$q$, 'administrador'),
      (admin_, 'administrador lee las cuentas', $q$select count(*) from public.personal where email like '%@p.test'$q$, '3'),
      (admin_, 'administrador cambia un rol', format($q$update public.personal set rol = 'administrador' where uid = %L$q$, jefe_baja), '1'),
      (admin_, 'pero no el suyo', $q$update public.personal set rol = 'jefe-taller' where uid = auth.uid()$q$, '0'),
      (admin_, 'administrador no crea cuentas desde el navegador', $q$insert into public.personal (uid, email, rol) values (gen_random_uuid(), 'x@p.test', 'administrador')$q$, '42501'),
      (admin_, 'administrador carga facturación', $q$insert into public.empresas (nombre, cuit) values ('Nueva 3', '30545744569')$q$, '1'),
      (admin_, 'con un CUIT mal escrito no', $q$insert into public.empresas (nombre, cuit) values ('Nueva 4', '30-5')$q$, '23514'),
      (admin_, 'administrador da de baja una O.T.', $q$update public.ordenes set baja = now() where codigo = 'PCCC2222'$q$, '1'),
      (admin_, 'administrador cambia los límites', $q$update public.limites_avisos set ingreso = 20$q$, '1'),
      (admin_, 'con un número que no vale no', $q$update public.limites_avisos set ingreso = 400$q$, '23514'),
      -- Comercial.
      (comercial, 'rol del comercial', $q$select public.mi_rol()$q$, 'comercial'),
      (comercial, 'comercial sin nada asignado', $q$select jsonb_array_length(public.mis_transformadores() -> 'trafos')$q$, '0'),
      (admin_, 'administrador elige el comercial', format($q$update public.transformadores set comercial = %L where id = 'pta'$q$, comercial), '1'),
      (comercial, 'comercial ve el suyo', $q$select string_agg(t ->> 'numero' || ' ' || (t ->> 'empresa'), ',') from jsonb_array_elements(public.mis_transformadores() -> 'trafos') t$q$, '1001 Empresa A'),
      (comercial, 'con sus O.T. activas', $q$select string_agg(o ->> 'codigo', ',') from jsonb_array_elements(public.mis_transformadores() -> 'trafos' -> 0 -> 'ordenes') o$q$, 'PAAA2222'),
      (comercial, 'comercial no lee tablas', $q$select (select count(*) from public.empresas) + (select count(*) from public.ordenes) + (select count(*) from public.transformadores) + (select count(*) from public.archivos) + (select count(*) from public.comerciales)$q$, '0'),
      (comercial, 'comercial no ve PDF', $q$select count(*) from storage.objects where bucket_id = 'ordenes'$q$, '0'),
      (comercial, 'comercial no tiene portal', $q$select public.mi_portal()$q$, null)
    ) as t (quien, nombre, pedido, espera)
  loop
    perform set_config('request.jwt.claims', case when p.quien is null then '{"role":"anon"}' else
      json_build_object('sub', p.quien, 'role', 'authenticated', 'email', (select email from auth.users where id = p.quien))::text end, true);
    perform set_config('role', case when p.quien is null then 'anon' else 'authenticated' end, true);
    begin
      if p.pedido like 'select%' then
        execute p.pedido into obtenido;
      else
        execute p.pedido;
        get diagnostics filas = row_count;
        obtenido := filas::text;
      end if;
    exception when others then
      obtenido := sqlstate;
    end;
    perform set_config('role', yo, true);
    if obtenido is not distinct from p.espera then
      bien := bien + 1;
    else
      mal := mal || format(E'\n- %s: esperaba %s y dio %s', p.nombre, coalesce(p.espera, 'nada'), coalesce(obtenido, 'nada'));
    end if;
  end loop;
  raise exception 'Pruebas bien: %. Mal: %', bien, coalesce(nullif(mal, ''), 'ninguna');
end $prueba$;
