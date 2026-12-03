-- Fase 9: interruptor de predicciones por barbero (apagado por defecto).
--   * El job de Python (data-science/) solo entrena para barberos con ml_enabled.
--   * La app solo muestra predicciones de un modelo promovido (ml_runs.promoted),
--     y el job solo promueve si le gana al baseline con muestra suficiente.

alter table public.barbers add column ml_enabled boolean not null default false;

grant update (ml_enabled) on public.barbers to authenticated;
