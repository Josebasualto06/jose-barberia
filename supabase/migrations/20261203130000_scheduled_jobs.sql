-- Fase 10: tareas programadas (Vercel Cron -> Route Handler con service_role).
--   * Diaria: borrar datos que el aviso de privacidad promete no guardar más de un
--     día (huella de la IP al reservar), aunque ese día nadie haya reservado.
--   * Mensual: aplicar el plazo de conservación de cada barbero (anonimizar a los
--     clientes sin contacto en `retention_years`), que antes se hacía a mano.
-- Ninguna de estas funciones la puede ejecutar anon ni authenticated.

-- Devuelve cuántas filas borró de cada tabla, para el log del cron.
create function public.purge_expired_data()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_attempts integer;
begin
  delete from public.booking_attempts where created_at < now() - interval '1 day';
  get diagnostics v_attempts = row_count;
  return jsonb_build_object('booking_attempts', v_attempts);
end;
$$;

-- Igual que clients_past_retention(), pero para todos los barberos (sin auth.uid()).
create function public.clients_past_retention_all()
returns table (barber_id uuid, client_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  with contact as (
    select c.barber_id, c.id, greatest(c.created_at, max(a.starts_at)) as last_contact
    from public.clients c
    left join public.appointments a on a.client_id = c.id and a.barber_id = c.barber_id
    where c.anonymized_at is null
    group by c.barber_id, c.id, c.created_at
  )
  select ct.barber_id, ct.id
  from contact ct
  join public.barbers b on b.id = ct.barber_id
  where ct.last_contact < now() - make_interval(years => b.retention_years)
  order by ct.barber_id, ct.last_contact
$$;

revoke execute on function public.purge_expired_data(), public.clients_past_retention_all() from public, anon, authenticated;
grant execute on function public.purge_expired_data(), public.clients_past_retention_all() to service_role;
-- El cron anonimiza con la misma función que usa el barbero (una sola definición de "anonimizar").
grant execute on function public.anonymize_client(uuid) to service_role;
