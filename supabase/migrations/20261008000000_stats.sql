-- Métricas del negocio calculadas en SQL (GROUP BY), no en la app.
-- Todas son security invoker: corren con los permisos del barbero y RLS limita
-- los datos a los suyos. Fechas y horas se agrupan en la ZONA DEL BARBERO
-- (una cita del lunes 23:30 en Santiago es lunes, aunque en UTC sea martes).
-- Rangos acotados a 2 años para que nadie dispare consultas gigantes.

create function public.stats_barber_timezone()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select b.timezone from public.barbers b where b.id = (select auth.uid())
$$;

-- Minutos totales de un multirango (suma de sus tramos).
create function public.stats_multirange_minutes(p_ranges tstzmultirange)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum(extract(epoch from upper(r) - lower(r))) / 60, 0) from unnest(p_ranges) as r
$$;

-- Una fila por día local del rango (también los días sin citas).
create function public.stats_daily(p_from date, p_to date)
returns table (
  day date,
  appointments integer,
  completed integer,
  no_shows integer,
  cancelled integer,
  revenue bigint,
  expected_revenue bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name),
  days as (
    select g::date as day
    from generate_series(p_from, least(p_to, p_from + 731), interval '1 day') as g
  ),
  appts as (
    select (a.starts_at at time zone tz.name)::date as day, a.status, a.price_charged
    from public.appointments a, tz
    where a.barber_id = (select auth.uid())
      and a.starts_at >= (p_from::timestamp at time zone tz.name)
      and a.starts_at < ((least(p_to, p_from + 731) + 1)::timestamp at time zone tz.name)
  )
  select
    d.day,
    (count(a.status) filter (where a.status in ('pendiente', 'confirmada', 'completada')))::integer,
    (count(a.status) filter (where a.status = 'completada'))::integer,
    (count(a.status) filter (where a.status = 'no_show'))::integer,
    (count(a.status) filter (where a.status = 'cancelada'))::integer,
    coalesce(sum(a.price_charged) filter (where a.status = 'completada'), 0)::bigint,
    coalesce(sum(a.price_charged) filter (where a.status in ('pendiente', 'confirmada')), 0)::bigint
  from days d
  left join appts a on a.day = d.day
  group by d.day
  order by d.day
$$;

-- Demanda y ocupación por día de semana × hora local.
-- available_minutes: horario de atención (el actual) menos bloqueos.
-- booked_minutes: citas activas dentro de lo disponible.
-- Nota: aplica el horario ACTUAL también a días pasados (no se guarda historial de horarios).
create function public.stats_weekday_hour(p_from date, p_to date)
returns table (
  weekday smallint,
  hour smallint,
  days integer,
  appointments integer,
  completed integer,
  no_shows integer,
  revenue bigint,
  available_minutes integer,
  booked_minutes integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name),
  bounds as (
    select
      p_from as first_day,
      least(p_to, p_from + 731) as last_day,
      (p_from::timestamp at time zone tz.name) as range_start,
      ((least(p_to, p_from + 731) + 1)::timestamp at time zone tz.name) as range_end
    from tz
  ),
  days as (
    select g::date as day from bounds, generate_series(bounds.first_day, bounds.last_day, interval '1 day') as g
  ),
  open_by_day as (
    select d.day, range_agg(tstzrange((d.day + h.opens) at time zone tz.name, (d.day + h.closes) at time zone tz.name, '[)')) as open
    from days d
    cross join tz
    join public.business_hours h
      on h.barber_id = (select auth.uid()) and h.weekday = extract(dow from d.day)
    group by d.day
  ),
  blocked as (
    select coalesce(range_agg(tstzrange(t.starts_at, t.ends_at, '[)')), '{}'::tstzmultirange) as ranges
    from public.time_blocks t, bounds
    where t.barber_id = (select auth.uid()) and t.starts_at < bounds.range_end and t.ends_at > bounds.range_start
  ),
  booked as (
    select coalesce(range_agg(tstzrange(a.starts_at, a.ends_at, '[)')), '{}'::tstzmultirange) as ranges
    from public.appointments a, bounds
    where a.barber_id = (select auth.uid())
      and a.status in ('pendiente', 'confirmada', 'completada')
      and a.starts_at < bounds.range_end and a.ends_at > bounds.range_start
  ),
  buckets as (
    select
      d.day,
      extract(dow from d.day)::smallint as weekday,
      h::smallint as hour,
      tstzrange((d.day + make_interval(hours => h)) at time zone tz.name, (d.day + make_interval(hours => h + 1)) at time zone tz.name, '[)') as span
    from days d
    cross join generate_series(0, 23) as h
    cross join tz
  ),
  capacity as (
    select
      b.weekday,
      b.hour,
      (coalesce(o.open, '{}'::tstzmultirange) * multirange(b.span)) - blocked.ranges as available
    from buckets b
    left join open_by_day o on o.day = b.day
    cross join blocked
  ),
  capacity_by_slot as (
    select
      c.weekday,
      c.hour,
      sum(public.stats_multirange_minutes(c.available))::integer as available_minutes,
      sum(public.stats_multirange_minutes(c.available * booked.ranges))::integer as booked_minutes
    from capacity c
    cross join booked
    group by c.weekday, c.hour
  ),
  starts as (
    select
      extract(dow from a.starts_at at time zone tz.name)::smallint as weekday,
      extract(hour from a.starts_at at time zone tz.name)::smallint as hour,
      a.status,
      a.price_charged
    from public.appointments a, tz, bounds
    where a.barber_id = (select auth.uid()) and a.starts_at >= bounds.range_start and a.starts_at < bounds.range_end
  ),
  day_counts as (
    select extract(dow from d.day)::smallint as weekday, count(*)::integer as days from days d group by 1
  )
  select
    cs.weekday,
    cs.hour,
    dc.days,
    (count(s.status) filter (where s.status in ('pendiente', 'confirmada', 'completada')))::integer,
    (count(s.status) filter (where s.status = 'completada'))::integer,
    (count(s.status) filter (where s.status = 'no_show'))::integer,
    coalesce(sum(s.price_charged) filter (where s.status = 'completada'), 0)::bigint,
    cs.available_minutes,
    cs.booked_minutes
  from capacity_by_slot cs
  join day_counts dc on dc.weekday = cs.weekday
  left join starts s on s.weekday = cs.weekday and s.hour = cs.hour
  group by cs.weekday, cs.hour, dc.days, cs.available_minutes, cs.booked_minutes
  order by cs.weekday, cs.hour
$$;

-- Servicios: cuántas veces se completaron y cuánto facturaron.
create function public.stats_services(p_from date, p_to date)
returns table (service_id uuid, name text, completed integer, revenue bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name)
  select s.id, s.name, count(*)::integer, coalesce(sum(a.price_charged), 0)::bigint
  from public.appointments a
  join public.services s on s.id = a.service_id
  cross join tz
  where a.barber_id = (select auth.uid())
    and a.status = 'completada'
    and a.starts_at >= (p_from::timestamp at time zone tz.name)
    and a.starts_at < ((least(p_to, p_from + 731) + 1)::timestamp at time zone tz.name)
  group by s.id, s.name
  order by count(*) desc, s.name
$$;

-- Retención por cohorte (mes de la primera visita completada): ¿volvieron a los 30/60/90 días?
-- eligible_N = clientes cuya primera visita fue hace al menos N días (si no, aún no se puede saber).
create function public.stats_retention()
returns table (
  cohort date,
  clients integer,
  eligible_30 integer,
  returned_30 integer,
  eligible_60 integer,
  returned_60 integer,
  eligible_90 integer,
  returned_90 integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name),
  today as (select (now() at time zone tz.name)::date as day from tz),
  visits as (
    select a.client_id, (a.starts_at at time zone tz.name)::date as day
    from public.appointments a, tz
    where a.barber_id = (select auth.uid()) and a.status = 'completada'
  ),
  firsts as (
    select v.client_id, min(v.day) as first_day from visits v group by v.client_id
  ),
  second_visit as (
    select f.client_id, f.first_day, min(v.day) filter (where v.day > f.first_day) as next_day
    from firsts f join visits v on v.client_id = f.client_id
    group by f.client_id, f.first_day
  )
  select
    date_trunc('month', sv.first_day)::date,
    count(*)::integer,
    (count(*) filter (where today.day - sv.first_day >= 30))::integer,
    (count(*) filter (where today.day - sv.first_day >= 30 and sv.next_day - sv.first_day <= 30))::integer,
    (count(*) filter (where today.day - sv.first_day >= 60))::integer,
    (count(*) filter (where today.day - sv.first_day >= 60 and sv.next_day - sv.first_day <= 60))::integer,
    (count(*) filter (where today.day - sv.first_day >= 90))::integer,
    (count(*) filter (where today.day - sv.first_day >= 90 and sv.next_day - sv.first_day <= 90))::integer
  from second_visit sv cross join today
  group by 1
  order by 1
$$;

-- Clientes "por volver": días desde su última visita vs SU intervalo habitual (mediana).
-- Con una sola visita no hay intervalo propio: se usa la mediana general (basis = 'general').
-- Se excluye a quien ya tiene una cita futura agendada.
create function public.stats_overdue_clients()
returns table (
  client_id uuid,
  full_name text,
  phone_e164 text,
  marketing_consent boolean,
  visits integer,
  last_visit date,
  expected_interval_days numeric,
  basis text,
  days_since integer,
  ratio numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name),
  today as (select (now() at time zone tz.name)::date as day from tz),
  visits as (
    select distinct a.client_id, (a.starts_at at time zone tz.name)::date as day
    from public.appointments a, tz
    where a.barber_id = (select auth.uid()) and a.status = 'completada'
  ),
  gaps as (
    select v.client_id, v.day - lag(v.day) over (partition by v.client_id order by v.day) as gap
    from visits v
  ),
  personal as (
    select g.client_id, percentile_cont(0.5) within group (order by g.gap) as median_gap
    from gaps g where g.gap is not null group by g.client_id
  ),
  general as (
    select percentile_cont(0.5) within group (order by g.gap) as median_gap from gaps g where g.gap is not null
  ),
  summary as (
    select v.client_id, count(*)::integer as visits, max(v.day) as last_visit from visits v group by v.client_id
  ),
  booked_ahead as (
    select distinct a.client_id
    from public.appointments a
    where a.barber_id = (select auth.uid()) and a.status in ('pendiente', 'confirmada') and a.starts_at > now()
  )
  select
    c.id,
    c.full_name,
    c.phone_e164,
    c.marketing_consent,
    s.visits,
    s.last_visit,
    round(coalesce(p.median_gap, general.median_gap)::numeric, 1),
    case when p.median_gap is null then 'general' else 'personal' end,
    (today.day - s.last_visit)::integer,
    round(((today.day - s.last_visit) / coalesce(p.median_gap, general.median_gap))::numeric, 2)
  from summary s
  join public.clients c on c.id = s.client_id
  left join personal p on p.client_id = s.client_id
  cross join general
  cross join today
  where coalesce(p.median_gap, general.median_gap) > 0
    and not exists (select 1 from booked_ahead b where b.client_id = s.client_id)
  order by 10 desc
$$;

revoke execute on function
  public.stats_barber_timezone(),
  public.stats_multirange_minutes(tstzmultirange),
  public.stats_daily(date, date),
  public.stats_weekday_hour(date, date),
  public.stats_services(date, date),
  public.stats_retention(),
  public.stats_overdue_clients()
from public, anon;

grant execute on function
  public.stats_barber_timezone(),
  public.stats_multirange_minutes(tstzmultirange),
  public.stats_daily(date, date),
  public.stats_weekday_hour(date, date),
  public.stats_services(date, date),
  public.stats_retention(),
  public.stats_overdue_clients()
to authenticated;
