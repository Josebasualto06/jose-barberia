-- Congela el precio en cada cita al crearla (price_charged = precio del servicio
-- en ese momento) si no viene uno explícito. Si después cambia el precio del
-- servicio, las citas históricas y las métricas de ingresos no se reescriben.
-- El resto de la lógica (ends_at y cancelled_at) es idéntica a la migración inicial.
create or replace function public.appointments_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_duration integer;
  v_price integer;
  v_buffer integer;
begin
  if tg_op = 'INSERT'
     or new.starts_at is distinct from old.starts_at
     or new.service_id is distinct from old.service_id then
    select s.duration_minutes, s.price into v_duration, v_price
    from public.services s
    where s.id = new.service_id and s.barber_id = new.barber_id;

    if v_duration is null then
      raise exception 'service % does not belong to barber %', new.service_id, new.barber_id
        using errcode = '23503';
    end if;

    select b.buffer_minutes into v_buffer from public.barbers b where b.id = new.barber_id;
    new.ends_at := new.starts_at + make_interval(mins => v_duration + coalesce(v_buffer, 0));

    if tg_op = 'INSERT' and new.price_charged is null then
      new.price_charged := v_price;
    end if;
  else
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
