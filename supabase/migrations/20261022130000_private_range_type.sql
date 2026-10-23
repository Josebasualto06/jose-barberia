-- Deuda técnica: el tipo timerange solo lo usa la exclusion constraint de
-- business_hours, pero estando en public PostgREST exponía su multirango y sus
-- funciones como RPC.
--
-- No se puede mover con ALTER FUNCTION ... SET SCHEMA: en Supabase el rol de las
-- migraciones no es dueño de los constructores del rango ("must be owner of
-- function timerange"; en PGlite no se ve porque corre como superusuario). Se
-- recrea el tipo en `private`, se apunta la constraint al nuevo y se borra el
-- viejo (DROP TYPE arrastra sus constructores y su multirango).
-- authenticated no necesita USAGE en `private` para que la constraint funcione.

create schema private;
revoke all on schema private from public;

create function private.time_subtype_diff(x time, y time)
returns double precision
language sql
immutable
strict
set search_path = ''
as $$ select extract(epoch from (x - y)) $$;

create type private.timerange as range (subtype = time, subtype_diff = private.time_subtype_diff);

-- La tabla es chica (bloques de horario): reconstruir el índice es instantáneo.
alter table public.business_hours drop constraint business_hours_no_overlap;
alter table public.business_hours add constraint business_hours_no_overlap exclude using gist (
  barber_id with =,
  weekday with =,
  private.timerange(opens, closes) with &&
);

drop type public.timerange;
drop function public.time_subtype_diff(time, time);
