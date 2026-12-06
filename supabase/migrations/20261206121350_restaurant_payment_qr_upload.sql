-- Owner-only restaurant UPI QR uploads. Public reads are intentional for guest checkout.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tapmenu-restaurant-payment-qr',
  'tapmenu-restaurant-payment-qr',
  true,
  2097152,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "restaurant_payment_qr_owner_read"
on storage.objects for select to authenticated
using (
  bucket_id = 'tapmenu-restaurant-payment-qr'
  and tapmenu_private.is_restaurant_owner(((storage.foldername(name))[1])::uuid)
);

create policy "restaurant_payment_qr_owner_insert"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'tapmenu-restaurant-payment-qr'
  and tapmenu_private.is_restaurant_owner(((storage.foldername(name))[1])::uuid)
);

create policy "restaurant_payment_qr_owner_update"
on storage.objects for update to authenticated
using (
  bucket_id = 'tapmenu-restaurant-payment-qr'
  and tapmenu_private.is_restaurant_owner(((storage.foldername(name))[1])::uuid)
)
with check (
  bucket_id = 'tapmenu-restaurant-payment-qr'
  and tapmenu_private.is_restaurant_owner(((storage.foldername(name))[1])::uuid)
);

create policy "restaurant_payment_qr_owner_delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'tapmenu-restaurant-payment-qr'
  and tapmenu_private.is_restaurant_owner(((storage.foldername(name))[1])::uuid)
);
