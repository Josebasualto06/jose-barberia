-- Fase 5c: el cliente cambia su hora desde el link de la cita, y lista de espera.
-- Como en la Fase 5, lo público lo ejecuta SOLO el servidor (service_role) después
-- de validar el token o el slug, el límite de intentos y que la hora sea una de las
-- que entrega computeFreeSlots().

-- =============================================================================
-- Cambiar la hora desde el link
-- =============================================================================

-- Mismo plazo que cancelar (cancellation_notice_hours antes de la hora ACTUAL de la
-- cita). Los choques los decide la exclusion constraint (23P01). La cita vuelve a
-- 'pendiente': el barbero tiene que ver el cambio y confirmarlo.
create function public.reschedule_public_appointment(p_token uuid, p_starts_at timestamptz)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_status text;
  v_starts_at timestamptz;
  v_notice smallint;
  v_timezone text;
begin
  if p_starts_at <= now() then
    raise exception 'starts_at must be in the future' using errcode = '22023';
  end if;

  select a.id, a.status, a.starts_at, b.cancellation_notice_hours, b.timezone
    into v_id, v_status, v_starts_at, v_notice, v_timezone
  from public.appointments a
  join public.barbers b on b.id = a.barber_id
  where a.public_token = p_token
  for update of a;

  if not found then
    return 'no_encontrada';
  end if;
  if v_status not in ('pendiente', 'confirmada') then
    return 'no_modificable';
  end if;
  if v_starts_at - make_interval(hours => v_notice) < now() then
    return 'fuera_de_plazo';
  end if;
  if v_starts_at = p_starts_at then
    return 'misma_hora';
  end if;

  update public.appointments
  set starts_at = p_starts_at,
      status = 'pendiente',
      notes = left(concat_ws(E'\n', notes,
        'Hora cambiada por el cliente desde su link (antes: '
          || to_char(v_starts_at at time zone v_timezone, 'DD-MM-YYYY HH24:MI') || ').'), 1000)
  where id = v_id;
  return 'cambiada';
end;
$$;

-- Si una cita cambia de hora (la mueva el cliente o el barbero), los recordatorios
-- de la hora anterior ya no sirven: se borran para que se ofrezcan de nuevo.
-- security definer: el barbero solo puede borrar envíos manuales, y este reinicio
-- también debe alcanzar a los automáticos.
create function public.appointments_reset_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.reminder_log
  where appointment_id = new.id and barber_id = new.barber_id and kind in ('24h', '2h');
  return null;
end;
$$;

create trigger appointments_reset_reminders
  after update of starts_at on public.appointments
  for each row
  when (new.starts_at is distinct from old.starts_at)
  execute function public.appointments_reset_reminders();

-- =============================================================================
-- Lista de espera
-- =============================================================================

create table public.waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers (id) on delete cascade,
  client_id uuid not null,
  service_id uuid not null,
  -- Día local del barbero que el cliente quiere (se borra solo cuando pasa).
  desired_date date not null,
  note text check (char_length(note) <= 200),
  source text not null default 'public' check (source in ('public', 'manual')),
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, barber_id),
  unique (barber_id, client_id, service_id, desired_date),
  foreign key (client_id, barber_id) references public.clients (id, barber_id) on delete cascade,
  foreign key (service_id, barber_id) references public.services (id, barber_id) on delete cascade
);

create index waitlist_entries_barber_date_idx on public.waitlist_entries (barber_id, desired_date);
create index waitlist_entries_client_idx on public.waitlist_entries (client_id);
create index waitlist_entries_service_idx on public.waitlist_entries (service_id);

alter table public.waitlist_entries enable row level security;
revoke all on public.waitlist_entries from anon, authenticated;
grant select, insert, delete on public.waitlist_entries to authenticated;
grant update (note, notified_at) on public.waitlist_entries to authenticated;

create policy "waitlist_entries: ver propias" on public.waitlist_entries
  for select to authenticated using (barber_id = (select auth.uid()));
create policy "waitlist_entries: crear propias" on public.waitlist_entries
  for insert to authenticated with check (barber_id = (select auth.uid()));
create policy "waitlist_entries: editar propias" on public.waitlist_entries
  for update to authenticated using (barber_id = (select auth.uid())) with check (barber_id = (select auth.uid()));
create policy "waitlist_entries: borrar propias" on public.waitlist_entries
  for delete to authenticated using (barber_id = (select auth.uid()));

-- Anotarse desde la página pública. Igual que book_public_appointment: un cliente
-- existente NUNCA se modifica desde aquí (solo se registra que aceptó el aviso de
-- privacidad); si el nombre escrito no coincide, queda en la nota. Devuelve false
-- si ya estaba anotado para ese día y servicio.
create function public.join_public_waitlist(
  p_barber_id uuid,
  p_service_id uuid,
  p_desired_date date,
  p_full_name text,
  p_phone_e164 text,
  p_note text
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_today date;
  v_max_days smallint;
  v_client_id uuid;
  v_saved_name text;
  v_note text;
begin
  select (now() at time zone b.timezone)::date, b.max_advance_days into v_today, v_max_days
  from public.barbers b where b.id = p_barber_id;
  if v_today is null then
    raise exception 'barber % not found', p_barber_id using errcode = '23503';
  end if;
  if p_desired_date < v_today or p_desired_date > v_today + v_max_days then
    raise exception 'desired_date out of the booking window' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.services s where s.id = p_service_id and s.barber_id = p_barber_id and s.active
  ) then
    raise exception 'service % is not bookable for barber %', p_service_id, p_barber_id using errcode = '23503';
  end if;

  insert into public.clients as c (barber_id, full_name, phone_e164, privacy_accepted_at)
  values (p_barber_id, btrim(p_full_name), p_phone_e164, now())
  on conflict (barber_id, phone_e164) do update set privacy_accepted_at = now()
  returning c.id, c.full_name into v_client_id, v_saved_name;

  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if lower(v_saved_name) <> lower(btrim(p_full_name)) then
    v_note := concat_ws(' · ', v_note, 'Nombre escrito: ' || btrim(p_full_name));
  end if;

  insert into public.waitlist_entries (barber_id, client_id, service_id, desired_date, note, source)
  values (p_barber_id, v_client_id, p_service_id, p_desired_date, left(v_note, 200), 'public')
  on conflict (barber_id, client_id, service_id, desired_date) do nothing;
  return found;
end;
$$;

-- =============================================================================
-- Privacidad: la lista de espera también se suprime y se borra al vencer
-- =============================================================================

-- Igual que en 20261022120000_privacy.sql, más el borrado de la lista de espera.
create or replace function public.anonymize_client(p_client_id uuid)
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

  update public.appointments set notes = null where client_id = p_client_id and notes is not null;
  delete from public.waitlist_entries where client_id = p_client_id;
end;
$$;

-- Igual que en 20261203130000_scheduled_jobs.sql, más las anotaciones cuyo día ya pasó
-- (en la zona del barbero).
create or replace function public.purge_expired_data()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_attempts integer;
  v_waitlist integer;
begin
  delete from public.booking_attempts where created_at < now() - interval '1 day';
  get diagnostics v_attempts = row_count;

  delete from public.waitlist_entries w
  using public.barbers b
  where b.id = w.barber_id and w.desired_date < (now() at time zone b.timezone)::date;
  get diagnostics v_waitlist = row_count;

  return jsonb_build_object('booking_attempts', v_attempts, 'waitlist_entries', v_waitlist);
end;
$$;

-- =============================================================================
-- Permisos
-- =============================================================================

revoke execute on function
  public.reschedule_public_appointment(uuid, timestamptz),
  public.join_public_waitlist(uuid, uuid, date, text, text, text),
  public.appointments_reset_reminders()
from public, anon, authenticated;

grant execute on function
  public.reschedule_public_appointment(uuid, timestamptz),
  public.join_public_waitlist(uuid, uuid, date, text, text, text)
to service_role;
