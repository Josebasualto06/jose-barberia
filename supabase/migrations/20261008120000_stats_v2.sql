-- Estadísticas v2: meta mensual, pérdida por inasistencias, mejores clientes,
-- nuevos vs recurrentes y ritmo típico de visita. Mismas reglas que v1:
-- security invoker (RLS), zona horaria del barbero, solo authenticated.

-- Meta de ingresos del mes (CLP). Solo el barbero puede cambiarla.
alter table public.barbers
  add column monthly_revenue_goal integer check (monthly_revenue_goal between 0 and 100000000);
grant update (monthly_revenue_goal) on public.barbers to authenticated;

-- stats_daily + no_show_revenue (lo que se dejó de ganar). Cambiar las columnas
-- de retorno exige recrear la función.
drop function public.stats_daily(date, date);

create function public.stats_daily(p_from date, p_to date)
returns table (
  day date,
  appointments integer,
  completed integer,
  no_shows integer,
  cancelled integer,
  revenue bigint,
  expected_revenue bigint,
  no_show_revenue bigint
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
    coalesce(sum(a.price_charged) filter (where a.status in ('pendiente', 'confirmada')), 0)::bigint,
    coalesce(sum(a.price_charged) filter (where a.status = 'no_show'), 0)::bigint
  from days d
  left join appts a on a.day = d.day
  group by d.day
  order by d.day
$$;

-- Valor de cada cliente en TODO el historial (para la regla 80/20 y "mejores clientes").
create function public.stats_client_value()
returns table (
  client_id uuid,
  full_name text,
  phone_e164 text,
  revenue bigint,
  visits integer,
  first_visit date,
  last_visit date,
  median_interval_days numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name),
  visits as (
    select a.client_id, (a.starts_at at time zone tz.name)::date as day, a.price_charged
    from public.appointments a, tz
    where a.barber_id = (select auth.uid()) and a.status = 'completada'
  ),
  gaps as (
    select v.client_id, v.day - lag(v.day) over (partition by v.client_id order by v.day) as gap
    from (select distinct client_id, day from visits) v
  ),
  medians as (
    select g.client_id, percentile_cont(0.5) within group (order by g.gap) as median_gap
    from gaps g where g.gap is not null and g.gap > 0 group by g.client_id
  )
  select
    c.id,
    c.full_name,
    c.phone_e164,
    coalesce(sum(v.price_charged), 0)::bigint,
    count(*)::integer,
    min(v.day),
    max(v.day),
    round(m.median_gap::numeric, 1)
  from visits v
  join public.clients c on c.id = v.client_id
  left join medians m on m.client_id = v.client_id
  group by c.id, c.full_name, c.phone_e164, m.median_gap
  order by 4 desc, 5 desc
$$;

-- Clientes por mes: nuevos (primera visita completada ese mes) vs recurrentes.
create function public.stats_clients_monthly(p_from date, p_to date)
returns table (month date, new_clients integer, returning_clients integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name),
  visits as (
    select a.client_id, (a.starts_at at time zone tz.name)::date as day
    from public.appointments a, tz
    where a.barber_id = (select auth.uid()) and a.status = 'completada'
  ),
  firsts as (select v.client_id, min(v.day) as first_day from visits v group by v.client_id),
  months as (
    select g::date as month
    from generate_series(date_trunc('month', p_from), date_trunc('month', least(p_to, p_from + 731)), interval '1 month') as g
  ),
  active as (
    select distinct date_trunc('month', v.day)::date as month, v.client_id, f.first_day
    from visits v join firsts f on f.client_id = v.client_id
    where v.day between p_from and least(p_to, p_from + 731)
  )
  select
    m.month,
    (count(a.client_id) filter (where date_trunc('month', a.first_day) = m.month))::integer,
    (count(a.client_id) filter (where date_trunc('month', a.first_day) < m.month))::integer
  from months m
  left join active a on a.month = m.month
  group by m.month
  order by m.month
$$;

-- Ritmo típico de visita: mediana y rango intercuartil de días entre visitas
-- (por cliente con 2+ visitas, una mediana por cliente para que los muy
-- frecuentes no pesen más que el resto).
create function public.stats_visit_rhythm()
returns table (clients integer, median_days numeric, p25_days numeric, p75_days numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (select public.stats_barber_timezone() as name),
  visits as (
    select distinct a.client_id, (a.starts_at at time zone tz.name)::date as day
    from public.appointments a, tz
    where a.barber_id = (select auth.uid()) and a.status = 'completada'
  ),
  gaps as (
    select v.client_id, v.day - lag(v.day) over (partition by v.client_id order by v.day) as gap from visits v
  ),
  per_client as (
    select g.client_id, percentile_cont(0.5) within group (order by g.gap) as median_gap
    from gaps g where g.gap is not null and g.gap > 0 group by g.client_id
  )
  select
    count(*)::integer,
    round((percentile_cont(0.5) within group (order by median_gap))::numeric, 1),
    round((percentile_cont(0.25) within group (order by median_gap))::numeric, 1),
    round((percentile_cont(0.75) within group (order by median_gap))::numeric, 1)
  from per_client
$$;

revoke execute on function
  public.stats_daily(date, date),
  public.stats_client_value(),
  public.stats_clients_monthly(date, date),
  public.stats_visit_rhythm()
from public, anon;

grant execute on function
  public.stats_daily(date, date),
  public.stats_client_value(),
  public.stats_clients_monthly(date, date),
  public.stats_visit_rhythm()
to authenticated;
