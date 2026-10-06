-- Fotos de clientes: bucket PRIVADO (son datos personales), acceso solo con
-- URLs firmadas generadas en el servidor.
-- Convención de ruta: <barber_id>/<client_id>/<uuid>.<ext>
-- El primer segmento de la ruta debe ser el auth.uid() de quien opera.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-photos', 'client-photos', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "client-photos: ver propias" on storage.objects
  for select to authenticated
  using (bucket_id = 'client-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "client-photos: subir propias" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'client-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "client-photos: editar propias" on storage.objects
  for update to authenticated
  using (bucket_id = 'client-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'client-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "client-photos: borrar propias" on storage.objects
  for delete to authenticated
  using (bucket_id = 'client-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- photo_path de un cliente solo puede apuntar a la carpeta de su propio barbero.
alter table public.clients
  add constraint clients_photo_path_own_folder
  check (photo_path is null or photo_path like barber_id::text || '/%');
