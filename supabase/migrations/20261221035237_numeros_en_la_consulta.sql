-- La consulta pública da también los números del transformador, para que el cliente sepa cuál es: el N.º de trafo
-- (`serie`), salvo que sea temporal, y el N.º T de la empresa. Siguen afuera la empresa y los datos de la orden.
create or replace function public.seguimiento_publico(p_codigo text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select privado.seguimiento(o, t.equipo) || jsonb_strip_nulls(jsonb_build_object(
    'serie', case when not t.provisorio then t.numero end,
    'numeroT', t.numero_t
  ))
  from public.ordenes o
  join public.transformadores t on t.id = o.transformador
  where o.codigo = p_codigo and o.baja is null
$$;
