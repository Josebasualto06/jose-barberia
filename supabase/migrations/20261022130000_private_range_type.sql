-- Deuda técnica: el tipo timerange solo lo usa la exclusion constraint de
-- business_hours, pero estando en public PostgREST exponía su multirango y sus
-- funciones como RPC. Mover el tipo no arrastra sus constructores ni el
-- multirango, así que se mueve cada objeto. La constraint los referencia por
-- OID: sigue funcionando, y authenticated no necesita USAGE en el esquema
-- (probado: insert/update de business_hours y el 23P01 de traslape).

create schema private;
revoke all on schema private from public;

alter function public.time_subtype_diff(time, time) set schema private;
alter type public.timerange set schema private;
alter type public.timemultirange set schema private;
alter function public.timerange(time, time) set schema private;
alter function public.timerange(time, time, text) set schema private;
alter function public.timemultirange() set schema private;
alter function public.timemultirange(variadic private.timerange[]) set schema private;
alter function public.timemultirange(private.timerange) set schema private;
