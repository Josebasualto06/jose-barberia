-- =============================================================================
-- JB Barbería · Migración inicial
--
-- Principio: la base de datos es la última línea de defensa. Aislamiento entre
-- barberos (RLS + FKs compuestas), imposibilidad de traslapes (exclusion
-- constraints) y valores válidos (checks) se garantizan aquí, no solo en la app.
--
-- Convenciones:
--   * Todo instante se guarda en timestamptz (UTC); se convierte al mostrar.
--   * Montos en CLP como integer (sin decimales).
--   * weekday: 0 = domingo ... 6 = sábado (igual que extract(dow) y Date.getDay()).
--   * Tablas multi-tenant llevan barber_id y unique (id, barber_id) para que las
--     tablas hijas usen FKs compuestas: un registro jamás puede apuntar a datos
--     de otro barbero, aunque conozca su uuid (las FKs no pasan por RLS).
-- =============================================================================

create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Rango de horas del día para impedir bloques de atención traslapados.
create function public.time_subtype_diff(x time, y time)
returns double precision
language sql
immutable
strict
set search_path = ''
as $$ select extract(epoch from (x - y)) $$;

create type public.timerange as range (subtype = time, subtype_diff = public.time_subtype_diff);

-- -----------------------------------------------------------------------------
-- Funciones de trigger genéricas
-- -----------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- =============================================================================
-- barbers: un registro por cuenta de Supabase Auth (el "tenant").
-- =============================================================================

create table public.barbers (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  business_name text not null default '' check (char_length(business_name) <= 120),
  slug text not null unique
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$' and slug !~ '--'),
  city text not null default '' check (char_length(city) <= 120),
  timezone text not null default 'America/Santiago'
    check (timezone in ('America/Santiago', 'America/Punta_Arenas', 'Pacific/Easter')),
  currency text not null default 'CLP' check (currency ~ '^[A-Z]{3}$'),
  whatsapp_phone text check (whatsapp_phone ~ '^\+[1-9][0-9]{7,14}$'),
  instagram text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  slot_step_minutes smallint not null default 15 check (slot_step_minutes in (5, 10, 15, 20, 30, 60)),
  buffer_minutes smallint not null default 0 check (buffer_minutes between 0 and 120),
  min_notice_hours smallint not null default 2 check (min_notice_hours between 0 and 168),
  max_advance_days smallint not null default 30 check (max_advance_days between 1 and 365),
  cancellation_notice_hours smallint not null default 2 check (cancellation_notice_hours between 0 and 168),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger barbers_set_updated_at
  before update on public.barbers
  for each row execute function public.set_updated_at();

-- Cada usuario nuevo de Auth recibe su fila de barbero con un slug provisional.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.barbers (id, full_name, business_name, slug)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    left(coalesce(new.raw_user_meta_data ->> 'business_name', ''), 120),
    'barberia-' || left(replace(new.id::text, '-', ''), 12)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- Horarios y bloqueos
-- =============================================================================

create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens time not null,
  closes time not null,
  check (closes > opens),
  constraint business_hours_no_overlap exclude using gist (
    barber_id with =,
    weekday with =,
    public.timerange(opens, closes) with &&
  )
);

create index business_hours_barber_weekday_idx on public.business_hours (barber_id, weekday);

create table public.time_blocks (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index time_blocks_barber_starts_idx on public.time_blocks (barber_id, starts_at);

-- =============================================================================
-- Servicios
-- =============================================================================

create table public.services (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  price integer not null check (price >= 0),
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barber_id)
);

create index services_barber_idx on public.services (barber_id);

create trigger services_set_updated_at
  before update on public.services
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Clientes
-- =============================================================================

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  notes text check (char_length(notes) <= 2000),
  photo_path text check (char_length(photo_path) <= 300),
  is_favorite boolean not null default false,
  -- Aceptación del aviso de privacidad (requisito para reservar online).
  privacy_accepted_at timestamptz,
  -- Consentimiento separado y opcional para mensajes promocionales.
  marketing_consent boolean not null default false,
  marketing_consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not marketing_consent or marketing_consent_at is not null),
  unique (barber_id, phone_e164),
  unique (id, barber_id)
);

create trigger clients_set_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Citas
-- =============================================================================

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  client_id uuid not null,
  service_id uuid not null,
  starts_at timestamptz not null,
  -- Lo calcula appointments_before_write: starts_at + duración + buffer.
  ends_at timestamptz not null,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'confirmada', 'completada', 'cancelada', 'no_show')),
  price_charged integer check (price_charged >= 0),
  source text not null default 'manual' check (source in ('manual', 'public')),
  notes text check (char_length(notes) <= 1000),
  public_token uuid not null default gen_random_uuid() unique,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barber_id),
  -- NO ACTION (no RESTRICT) para que borrar un barbero en cascada funcione:
  -- se verifica al final de la sentencia, cuando las citas ya se borraron.
  foreign key (client_id, barber_id) references public.clients (id, barber_id),
  foreign key (service_id, barber_id) references public.services (id, barber_id),
  check (ends_at > starts_at),
  check ((status = 'cancelada') = (cancelled_at is not null)),
  -- '[)' = intervalo semiabierto: 10:00-10:30 y 10:30-11:00 no chocan.
  constraint appointments_no_overlap exclude using gist (
    barber_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status in ('pendiente', 'confirmada', 'completada'))
);

create index appointments_barber_starts_idx on public.appointments (barber_id, starts_at);
create index appointments_client_idx on public.appointments (client_id);
create index appointments_service_idx on public.appointments (service_id);
-- Búsqueda de citas por recordar (cron de recordatorios, cruza todos los barberos).
create index appointments_reminder_window_idx on public.appointments (starts_at)
  where status in ('pendiente', 'confirmada');

-- security invoker: corre con los permisos de quien escribe, así que un barbero
-- solo "ve" sus propios servicios al calcular ends_at.
create function public.appointments_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_duration integer;
  v_buffer integer;
begin
  if tg_op = 'INSERT'
     or new.starts_at is distinct from old.starts_at
     or new.service_id is distinct from old.service_id then
    select s.duration_minutes into v_duration
    from public.services s
    where s.id = new.service_id and s.barber_id = new.barber_id;

    if v_duration is null then
      raise exception 'service % does not belong to barber %', new.service_id, new.barber_id
        using errcode = '23503';
    end if;

    select b.buffer_minutes into v_buffer from public.barbers b where b.id = new.barber_id;
    new.ends_at := new.starts_at + make_interval(mins => v_duration + coalesce(v_buffer, 0));
  else
    -- ends_at no es editable directamente.
    new.ends_at := old.ends_at;
  end if;

  if new.status = 'cancelada' then
    if tg_op = 'INSERT' or old.status <> 'cancelada' then
      new.cancelled_at := now();
    end if;
  else
    new.cancelled_at := null;
  end if;

  return new;
end;
$$;

create trigger appointments_before_write
  before insert or update on public.appointments
  for each row execute function public.appointments_before_write();

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Recordatorios (los escribe solo el cron con service_role)
-- =============================================================================

create table public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null,
  appointment_id uuid not null,
  kind text not null check (kind in ('24h', '2h')),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms', 'email')),
  -- 'pending' permite "reclamar" el envío con insert ... on conflict do nothing
  -- antes de llamar al proveedor: dos ejecuciones del cron nunca envían doble.
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  provider_message_id text,
  error text,
  attempts smallint not null default 0 check (attempts >= 0),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (appointment_id, kind),
  foreign key (appointment_id, barber_id)
    references public.appointments (id, barber_id) on delete cascade
);

create index reminder_log_barber_idx on public.reminder_log (barber_id);

-- =============================================================================
-- Machine Learning (las escribe solo el job de Python con service_role)
-- =============================================================================

create table public.ml_runs (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  model_name text not null check (char_length(model_name) between 1 and 80),
  version text not null check (char_length(version) between 1 and 40),
  trained_at timestamptz not null default now(),
  n_samples integer not null check (n_samples >= 0),
  metrics jsonb not null default '{}'::jsonb,
  baseline_metrics jsonb not null default '{}'::jsonb,
  promoted boolean not null default false,
  unique (id, barber_id)
);

create index ml_runs_barber_model_idx on public.ml_runs (barber_id, model_name, trained_at desc);
-- A lo más un modelo "oficial" por barbero y tipo: la UI nunca duda cuál mostrar.
create unique index ml_runs_one_promoted_idx on public.ml_runs (barber_id, model_name) where promoted;

create table public.ml_demand_forecast (
  run_id uuid not null,
  barber_id uuid not null,
  date date not null,
  hour smallint not null check (hour between 0 and 23),
  predicted_bookings double precision not null check (predicted_bookings >= 0),
  lower double precision not null check (lower >= 0),
  upper double precision not null,
  primary key (run_id, date, hour),
  check (lower <= predicted_bookings and predicted_bookings <= upper),
  foreign key (run_id, barber_id) references public.ml_runs (id, barber_id) on delete cascade
);

create index ml_demand_forecast_barber_idx on public.ml_demand_forecast (barber_id, date);

create table public.ml_client_segments (
  run_id uuid not null,
  client_id uuid not null,
  barber_id uuid not null,
  segment text not null check (char_length(segment) between 1 and 60),
  rfm jsonb not null default '{}'::jsonb,
  primary key (run_id, client_id),
  foreign key (run_id, barber_id) references public.ml_runs (id, barber_id) on delete cascade,
  foreign key (client_id, barber_id) references public.clients (id, barber_id) on delete cascade
);

create index ml_client_segments_barber_idx on public.ml_client_segments (barber_id);
create index ml_client_segments_client_idx on public.ml_client_segments (client_id);

create table public.ml_client_risk (
  run_id uuid not null,
  client_id uuid not null,
  barber_id uuid not null,
  days_since_last integer not null check (days_since_last >= 0),
  expected_interval_days double precision check (expected_interval_days > 0),
  churn_risk double precision not null check (churn_risk between 0 and 1),
  primary key (run_id, client_id),
  foreign key (run_id, barber_id) references public.ml_runs (id, barber_id) on delete cascade,
  foreign key (client_id, barber_id) references public.clients (id, barber_id) on delete cascade
);

create index ml_client_risk_barber_idx on public.ml_client_risk (barber_id);
create index ml_client_risk_client_idx on public.ml_client_risk (client_id);

create table public.ml_noshow_scores (
  run_id uuid not null,
  appointment_id uuid not null,
  barber_id uuid not null,
  probability double precision not null check (probability between 0 and 1),
  primary key (run_id, appointment_id),
  foreign key (run_id, barber_id) references public.ml_runs (id, barber_id) on delete cascade,
  foreign key (appointment_id, barber_id) references public.appointments (id, barber_id) on delete cascade
);

create index ml_noshow_scores_barber_idx on public.ml_noshow_scores (barber_id);
create index ml_noshow_scores_appointment_idx on public.ml_noshow_scores (appointment_id);

create table public.ml_insights (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  run_id uuid references public.ml_runs (id) on delete set null,
  kind text not null check (char_length(kind) between 1 and 60),
  message text not null check (char_length(message) between 1 and 500),
  evidence jsonb not null default '{}'::jsonb,
  n_samples integer not null check (n_samples >= 0),
  confidence double precision not null check (confidence between 0 and 1),
  dismissed boolean not null default false,
  created_at timestamptz not null default now()
);

create index ml_insights_barber_idx on public.ml_insights (barber_id, dismissed, created_at desc);
create index ml_insights_run_idx on public.ml_insights (run_id);

-- =============================================================================
-- Privilegios
--
-- anon: CERRADO por completo. Lo público (reserva, link de cita) pasa por el
-- servidor con service_role tras validar slug/public_token.
-- authenticated: solo lo mínimo; RLS filtra además por fila.
-- TRUNCATE se revoca explícitamente porque RLS no lo cubre.
-- =============================================================================

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

grant select on public.barbers to authenticated;
grant update (
  full_name, business_name, slug, city, timezone, currency, whatsapp_phone, instagram,
  slot_step_minutes, buffer_minutes, min_notice_hours, max_advance_days, cancellation_notice_hours
) on public.barbers to authenticated;

grant select, insert, update, delete on
  public.business_hours,
  public.time_blocks,
  public.services,
  public.clients,
  public.appointments
to authenticated;

grant select on
  public.reminder_log,
  public.ml_runs,
  public.ml_demand_forecast,
  public.ml_client_segments,
  public.ml_client_risk,
  public.ml_noshow_scores,
  public.ml_insights
to authenticated;

grant update (dismissed) on public.ml_insights to authenticated;

-- Las funciones de trigger no se invocan directo, pero el resto sí debe poder
-- ejecutarse durante inserts/updates de authenticated.
grant execute on function public.set_updated_at() to authenticated;
grant execute on function public.appointments_before_write() to authenticated;
grant execute on function public.time_subtype_diff(time, time) to authenticated;
-- Constructor del rango usado por la exclusion constraint de business_hours.
grant execute on function public.timerange(time, time) to authenticated;

-- =============================================================================
-- Row Level Security
-- (select auth.uid()) se evalúa una vez por consulta, no una vez por fila.
-- =============================================================================

alter table public.barbers enable row level security;
alter table public.business_hours enable row level security;
alter table public.time_blocks enable row level security;
alter table public.services enable row level security;
alter table public.clients enable row level security;
alter table public.appointments enable row level security;
alter table public.reminder_log enable row level security;
alter table public.ml_runs enable row level security;
alter table public.ml_demand_forecast enable row level security;
alter table public.ml_client_segments enable row level security;
alter table public.ml_client_risk enable row level security;
alter table public.ml_noshow_scores enable row level security;
alter table public.ml_insights enable row level security;

create policy "barbers: ver la propia fila" on public.barbers
  for select to authenticated
  using (id = (select auth.uid()));

create policy "barbers: editar la propia fila" on public.barbers
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Tablas operativas: CRUD completo solo sobre filas propias.
do $$
declare
  t text;
begin
  foreach t in array array['business_hours', 'time_blocks', 'services', 'clients', 'appointments']
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (barber_id = (select auth.uid()))',
      t || ': ver propias', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (barber_id = (select auth.uid()))',
      t || ': crear propias', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (barber_id = (select auth.uid())) with check (barber_id = (select auth.uid()))',
      t || ': editar propias', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (barber_id = (select auth.uid()))',
      t || ': borrar propias', t);
  end loop;
end;
$$;

-- Tablas de solo lectura para el barbero (escribe service_role).
do $$
declare
  t text;
begin
  foreach t in array array[
    'reminder_log', 'ml_runs', 'ml_demand_forecast', 'ml_client_segments',
    'ml_client_risk', 'ml_noshow_scores', 'ml_insights'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (barber_id = (select auth.uid()))',
      t || ': ver propias', t);
  end loop;
end;
$$;

create policy "ml_insights: descartar propios" on public.ml_insights
  for update to authenticated
  using (barber_id = (select auth.uid()))
  with check (barber_id = (select auth.uid()));
