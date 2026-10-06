-- Reemplaza el horario semanal completo del barbero en UNA transacción.
-- Hacerlo desde la app con delete + insert separados podría dejar al barbero
-- sin horario si el insert falla (p. ej. bloques traslapados).
--
-- p_hours: [{"weekday": 1, "opens": "10:00", "closes": "14:00"}, ...]
-- El barber_id sale de la sesión (auth.uid()), nunca de un parámetro.
create function public.set_business_hours(p_hours jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_barber uuid := (select auth.uid());
begin
  if v_barber is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if jsonb_typeof(p_hours) is distinct from 'array' then
    raise exception 'p_hours must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_hours) > 42 then
    raise exception 'too many blocks (max 42)' using errcode = '22023';
  end if;

  delete from public.business_hours where barber_id = v_barber;

  insert into public.business_hours (barber_id, weekday, opens, closes)
  select v_barber, (block ->> 'weekday')::smallint, (block ->> 'opens')::time, (block ->> 'closes')::time
  from jsonb_array_elements(p_hours) as block;
end;
$$;

revoke execute on function public.set_business_hours(jsonb) from public, anon;
grant execute on function public.set_business_hours(jsonb) to authenticated;
