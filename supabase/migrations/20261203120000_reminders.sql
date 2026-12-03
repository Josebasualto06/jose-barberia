-- Fase 8: recordatorios y reseñas.
--
-- Primera entrega manual: el barbero envía cada mensaje desde su propio WhatsApp
-- (link wa.me) y la app registra que lo hizo, para no ofrecérselo de nuevo. Un
-- envío automático futuro (API de WhatsApp + cron) escribirá en la misma tabla con
-- service_role y method = 'auto'.

-- =============================================================================
-- Ajustes del barbero
-- =============================================================================

alter table public.barbers
  -- Link para dejar una reseña (Google, Instagram...). Solo https: va dentro de un
  -- mensaje a clientes y no debe poder apuntar a otro esquema.
  add column review_url text
    check (char_length(review_url) <= 500 and review_url ~ '^https://[^[:space:]]+$'),
  add column remind_day_before boolean not null default true,
  add column remind_same_day boolean not null default true;

grant update (review_url, remind_day_before, remind_same_day) on public.barbers to authenticated;

-- =============================================================================
-- reminder_log: reseñas y envíos manuales
-- =============================================================================

alter table public.reminder_log
  drop constraint reminder_log_kind_check,
  add constraint reminder_log_kind_check check (kind in ('24h', '2h', 'review')),
  add column method text not null default 'auto' check (method in ('auto', 'manual')),
  add constraint reminder_log_sent_has_time check (status <> 'sent' or sent_at is not null);

-- El barbero solo registra envíos manuales ya hechos (o que decidió omitir) y puede
-- deshacerlos. Los estados intermedios del envío automático (pending/failed) y sus
-- datos de proveedor siguen siendo solo del servidor. La FK compuesta
-- (appointment_id, barber_id) impide registrar citas de otro barbero.
grant insert (barber_id, appointment_id, kind, status, method, sent_at) on public.reminder_log to authenticated;
grant delete on public.reminder_log to authenticated;

create policy "reminder_log: registrar envíos manuales" on public.reminder_log
  for insert to authenticated
  with check (barber_id = (select auth.uid()) and method = 'manual' and status in ('sent', 'skipped'));

create policy "reminder_log: deshacer envíos manuales" on public.reminder_log
  for delete to authenticated
  using (barber_id = (select auth.uid()) and method = 'manual');
