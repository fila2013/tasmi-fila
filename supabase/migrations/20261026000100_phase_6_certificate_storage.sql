-- Phase 6: private, immutable logo assets. No service key is used by the application.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificate-assets', 'certificate-assets', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Restrictive guards keep this bucket private even if another feature has a
-- permissive catch-all policy for authenticated or anonymous storage users.
create policy certificate_assets_admin_guard on storage.objects
as restrictive for all to authenticated
using (bucket_id <> 'certificate-assets' or (
  (select private.current_app_role()) = 'admin'
  and name ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$'
))
with check (bucket_id <> 'certificate-assets' or (
  (select private.current_app_role()) = 'admin'
  and name ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$'
));

create policy certificate_assets_deny_anon on storage.objects
as restrictive for all to anon
using (bucket_id <> 'certificate-assets')
with check (bucket_id <> 'certificate-assets');

create policy certificate_assets_no_overwrite on storage.objects
as restrictive for update to authenticated
using (bucket_id <> 'certificate-assets')
with check (bucket_id <> 'certificate-assets');

-- Active profile authorization is checked at access time, even with a still-valid JWT.
-- UUID v4 filenames are generated server-side; filenames, URLs, and paths from forms are ignored.
create policy certificate_assets_select_admin on storage.objects
for select to authenticated using (
  bucket_id = 'certificate-assets'
  and (select private.current_app_role()) = 'admin'
  and name ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$'
);

create policy certificate_assets_insert_admin on storage.objects
for insert to authenticated with check (
  bucket_id = 'certificate-assets'
  and (select private.current_app_role()) = 'admin'
  and name ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$'
);

create policy certificate_assets_delete_admin on storage.objects
for delete to authenticated using (
  bucket_id = 'certificate-assets'
  and (select private.current_app_role()) = 'admin'
  and name ~ '^logos/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$'
);

-- Intentionally no UPDATE policy: uploads use unique names with upsert=false.
-- MIME/size limits are enforced by Storage HTTP; server validation also checks image signatures.
comment on column public.system_settings.school_logo_url is
  'Private certificate-assets object path logos/<uuid-v4>.(png|jpg|webp), not a public or signed URL. Re-upload legacy URLs through the Admin form.';

commit;
