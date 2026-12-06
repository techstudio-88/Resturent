-- Platform payment QR storage: public image delivery, admin-only writes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tapmenu-platform-assets',
  'TapMenu Platform Assets',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'tapmenu_platform_assets_admin_insert'
  ) then
    create policy tapmenu_platform_assets_admin_insert
      on storage.objects for insert to authenticated
      with check (
        bucket_id = 'tapmenu-platform-assets'
        and tapmenu_private.is_platform_admin()
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'tapmenu_platform_assets_admin_update'
  ) then
    create policy tapmenu_platform_assets_admin_update
      on storage.objects for update to authenticated
      using (
        bucket_id = 'tapmenu-platform-assets'
        and tapmenu_private.is_platform_admin()
      )
      with check (
        bucket_id = 'tapmenu-platform-assets'
        and tapmenu_private.is_platform_admin()
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'tapmenu_platform_assets_admin_delete'
  ) then
    create policy tapmenu_platform_assets_admin_delete
      on storage.objects for delete to authenticated
      using (
        bucket_id = 'tapmenu-platform-assets'
        and tapmenu_private.is_platform_admin()
      );
  end if;
end
$$;
