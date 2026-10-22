-- Fase 5b: derechos de los titulares (Ley 21.719, vigente desde el 1-12-2026).
--   * Supresión = anonimizar: se borran los datos que identifican al cliente y se
--     conservan sus citas (estadísticas). La foto se borra aparte por la Storage API.
--   * Bloqueo = suspensión temporal mientras se resuelve una solicitud: el cliente
--     no aparece en listas para contactarlo.
--   * Conservación: tras `retention_years` sin contacto el cliente se anonimiza.
--   * Registro de solicitudes: prueba de cumplimiento (principio de responsabilidad).

-- =============================================================================
-- Configuración de privacidad del barbero
-- =============================================================================

alter table public.barbers
  add column privacy_email text
    check (char_length(privacy_email) <= 254 and privacy_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column retention_years smallint not null default 3 check (retention_years between 1 and 10);

grant update (privacy_email, retention_years) on public.barbers to authenticated;

-- =============================================================================
-- Clientes: anonimizado y bloqueado
-- =============================================================================

alter table public.clients
  add column anonymized_at timestamptz,
  add column blocked_at timestamptz,
  alter column phone_e164 drop not null,
  -- Sin teléfono solo si está anonimizado; anonimizado = sin nada que lo identifique.
  add constraint clients_phone_unless_anonymized check (phone_e164 is not null or anonymized_at is not null),
  add constraint clients_anonymized_is_empty check (
    anonymized_at is null
    or (phone_e164 is null and notes is null and photo_path is null and not marketing_consent and blocked_at is null)
  );

-- Irreversible por diseño. Falla con 'citas_futuras' si tiene horas por venir
-- (hay que cancelarlas antes, para no dejar citas de alguien que ya no existe).
-- security invoker: RLS limita al barbero a sus propios clientes.
create function public.anonymize_client(p_client_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.appointments a
    where a.client_id = p_client_id and a.status in ('pendiente', 'confirmada') and a.starts_at > now()
  ) then
    raise exception 'citas_futuras' using errcode = 'P0001';
  end if;

  update public.clients
  set full_name = 'Cliente anonimizado',
      phone_e164 = null,
      notes = null,
      photo_path = null,
      is_favorite = false,
      privacy_accepted_at = null,
      marketing_consent = false,
      marketing_consent_at = null,
      blocked_at = null,
      anonymized_at = coalesce(anonymized_at, now())
  where id = p_client_id;

  if not found then
    raise exception 'cliente_no_encontrado' using errcode = 'P0002';
  end if;

  -- Las notas de las citas pueden traer el nombre (p. ej. "Nombre escrito al reservar").
  update public.appointments set notes = null where client_id = p_client_id and notes is not null;
end;
$$;

-- Clientes cuyo último contacto (cualquier cita, o su alta si nunca vino) es
-- anterior al plazo de conservación del barbero.
create function public.clients_past_retention()
returns table (client_id uuid, full_name text, last_contact date)
language sql
stable
security invoker
set search_path = ''
as $$
  with barber as (
    select b.retention_years, b.timezone from public.barbers b where b.id = (select auth.uid())
  ),
  contact as (
    select c.id, c.full_name, greatest(c.created_at, max(a.starts_at)) as last_contact
    from public.clients c
    left join public.appointments a on a.client_id = c.id
    where c.barber_id = (select auth.uid()) and c.anonymized_at is null
    group by c.id, c.full_name, c.created_at
  )
  select ct.id, ct.full_name, (ct.last_contact at time zone barber.timezone)::date
  from contact ct, barber
  where ct.last_contact < now() - make_interval(years => barber.retention_years)
  order by ct.last_contact
$$;

-- =============================================================================
-- Registro de solicitudes de los titulares
-- =============================================================================

create table public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  client_id uuid,
  kind text not null
    check (kind in ('acceso', 'rectificacion', 'supresion', 'oposicion', 'portabilidad', 'bloqueo')),
  channel text not null check (channel in ('correo', 'whatsapp', 'presencial', 'otro')),
  received_on date not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'resuelta', 'rechazada')),
  resolved_on date,
  -- Qué se hizo, no datos del cliente (sobreviven a su anonimización).
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  unique (id, barber_id),
  check ((status = 'pendiente') = (resolved_on is null)),
  check (resolved_on is null or resolved_on >= received_on),
  foreign key (client_id, barber_id) references public.clients (id, barber_id) on delete set null (client_id)
);

create index privacy_requests_barber_received_idx on public.privacy_requests (barber_id, received_on desc);
create index privacy_requests_client_idx on public.privacy_requests (client_id);

alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from anon, authenticated;
grant select, insert, update, delete on public.privacy_requests to authenticated;

create policy "privacy_requests: ver propias" on public.privacy_requests
  for select to authenticated using (barber_id = (select auth.uid()));
create policy "privacy_requests: crear propias" on public.privacy_requests
  for insert to authenticated with check (barber_id = (select auth.uid()));
create policy "privacy_requests: editar propias" on public.privacy_requests
  for update to authenticated using (barber_id = (select auth.uid())) with check (barber_id = (select auth.uid()));
create policy "privacy_requests: borrar propias" on public.privacy_requests
  for delete to authenticated using (barber_id = (select auth.uid()));

-- =============================================================================
-- Oposición a promociones desde el link de la cita (un clic, sin cuenta)
-- =============================================================================

create function public.revoke_marketing_by_token(p_token uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.clients c
  set marketing_consent = false, marketing_consent_at = null
  from public.appointments a
  where a.public_token = p_token and c.id = a.client_id and c.barber_id = a.barber_id;
  return found;
end;
$$;

-- =============================================================================
-- "Por volver": sin anonimizados (no hay a quién escribir) ni bloqueados
-- (su tratamiento está suspendido). Misma firma que en 20261008000000_stats.sql.
-- =============================================================================

create or replace function public.stats_overdue_clients()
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
    and c.anonymized_at is null
    and c.blocked_at is null
    and not exists (select 1 from booked_ahead b where b.client_id = s.client_id)
  order by 10 desc
$$;

-- =============================================================================
-- Permisos
-- =============================================================================

revoke execute on function
  public.anonymize_client(uuid),
  public.clients_past_retention(),
  public.revoke_marketing_by_token(uuid)
from public, anon, authenticated;

grant execute on function public.anonymize_client(uuid), public.clients_past_retention() to authenticated;
grant execute on function public.revoke_marketing_by_token(uuid) to service_role;
