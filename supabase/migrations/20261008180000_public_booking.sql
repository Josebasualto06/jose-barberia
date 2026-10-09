-- Fase 5: reserva pública. Todo lo de esta migración lo ejecuta SOLO el servidor
-- (service_role) después de validar Turnstile, el slug y que la hora sea una de
-- las que entrega computeFreeSlots(). anon y authenticated no pueden llamarlo.

-- =============================================================================
-- Límite de intentos por IP (sin Redis: unas pocas filas por hora)
-- =============================================================================

-- La IP se guarda como HMAC (seudónimo, Ley 19.628) y las filas viven un día.
create table public.booking_attempts (
  id bigint generated always as identity primary key,
  barber_id uuid not null references public.barbers (id) on delete cascade,
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index booking_attempts_lookup_idx on public.booking_attempts (barber_id, ip_hash, created_at);
create index booking_attempts_created_idx on public.booking_attempts (created_at);

alter table public.booking_attempts enable row level security;
-- Sin políticas: ni anon ni authenticated ven estas filas; service_role se salta RLS.
revoke all on public.booking_attempts from anon, authenticated;

-- Registra un intento y dice si está dentro del límite (true = puede seguir).
create function public.register_booking_attempt(
  p_barber_id uuid,
  p_ip_hash text,
  p_window_minutes integer,
  p_max_attempts integer
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_recent integer;
begin
  delete from public.booking_attempts where created_at < now() - interval '1 day';

  -- Serializa los intentos simultáneos de la misma IP: contar y registrar es atómico.
  perform pg_advisory_xact_lock(hashtextextended(p_barber_id::text || p_ip_hash, 0));

  select count(*) into v_recent
  from public.booking_attempts
  where barber_id = p_barber_id
    and ip_hash = p_ip_hash
    and created_at > now() - make_interval(mins => p_window_minutes);

  if v_recent >= p_max_attempts then
    return false;
  end if;

  insert into public.booking_attempts (barber_id, ip_hash) values (p_barber_id, p_ip_hash);
  return true;
end;
$$;

-- =============================================================================
-- Reservar: cliente + cita en una sola transacción
-- =============================================================================

-- Si la cita choca (23P01) se revierte también el cliente: no quedan clientes
-- "huérfanos" de reservas fallidas. Un cliente existente NUNCA se modifica desde
-- el formulario público (cualquiera puede escribir un teléfono ajeno): solo se
-- registra la aceptación de privacidad y, si la marca, el consentimiento de
-- marketing (nunca se revoca desde aquí). Si el nombre escrito no coincide con
-- el guardado, queda en las notas de la cita para que el barbero lo vea.
create function public.book_public_appointment(
  p_barber_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_full_name text,
  p_phone_e164 text,
  p_marketing_consent boolean
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_client_id uuid;
  v_saved_name text;
  v_notes text;
  v_token uuid;
begin
  if p_starts_at <= now() then
    raise exception 'starts_at must be in the future' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.services s
    where s.id = p_service_id and s.barber_id = p_barber_id and s.active
  ) then
    raise exception 'service % is not bookable for barber %', p_service_id, p_barber_id using errcode = '23503';
  end if;

  insert into public.clients as c (
    barber_id, full_name, phone_e164, privacy_accepted_at, marketing_consent, marketing_consent_at
  )
  values (
    p_barber_id, btrim(p_full_name), p_phone_e164, now(),
    p_marketing_consent, case when p_marketing_consent then now() end
  )
  on conflict (barber_id, phone_e164) do update
    set privacy_accepted_at = now(),
        marketing_consent = c.marketing_consent or excluded.marketing_consent,
        marketing_consent_at = case
          when excluded.marketing_consent and not c.marketing_consent then now()
          else c.marketing_consent_at
        end
  returning c.id, c.full_name into v_client_id, v_saved_name;

  if lower(v_saved_name) <> lower(btrim(p_full_name)) then
    v_notes := left('Nombre escrito al reservar: ' || btrim(p_full_name), 1000);
  end if;

  insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at, status, source, notes)
  values (p_barber_id, v_client_id, p_service_id, p_starts_at, p_starts_at, 'pendiente', 'public', v_notes)
  returning public_token into v_token;

  return v_token;
end;
$$;

-- =============================================================================
-- Cancelar desde el link de la cita
-- =============================================================================

create function public.cancel_public_appointment(p_token uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_status text;
  v_starts_at timestamptz;
  v_notice smallint;
begin
  select a.id, a.status, a.starts_at, b.cancellation_notice_hours
    into v_id, v_status, v_starts_at, v_notice
  from public.appointments a
  join public.barbers b on b.id = a.barber_id
  where a.public_token = p_token
  for update of a;

  if not found then
    return 'no_encontrada';
  end if;
  if v_status = 'cancelada' then
    return 'ya_cancelada';
  end if;
  if v_status not in ('pendiente', 'confirmada') then
    return 'no_cancelable';
  end if;
  if v_starts_at - make_interval(hours => v_notice) < now() then
    return 'fuera_de_plazo';
  end if;

  update public.appointments
  set status = 'cancelada',
      notes = left(concat_ws(E'\n', notes, 'Cancelada por el cliente desde su link.'), 1000)
  where id = v_id;
  return 'cancelada';
end;
$$;

-- =============================================================================
-- Permisos: solo el servidor
-- =============================================================================

revoke execute on function
  public.register_booking_attempt(uuid, text, integer, integer),
  public.book_public_appointment(uuid, uuid, timestamptz, text, text, boolean),
  public.cancel_public_appointment(uuid)
from public, anon, authenticated;

grant execute on function
  public.register_booking_attempt(uuid, text, integer, integer),
  public.book_public_appointment(uuid, uuid, timestamptz, text, text, boolean),
  public.cancel_public_appointment(uuid)
to service_role;
