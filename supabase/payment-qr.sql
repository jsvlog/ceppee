-- QR codes for the manual payment window (GCash + bank).
--
-- A student can either type the account number or scan the code; the images are
-- public on purpose (they are the same QR a cashier prints on a receipt), while
-- only an admin may upload or replace one. The public URL is kept in
-- site_settings: `pay_qr_gcash` and `pay_qr_bank`.
--
-- Idempotent.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-qr',
  'payment-qr',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "payment_qr_admin_insert" on storage.objects;
create policy "payment_qr_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'payment-qr' and public.is_admin());

drop policy if exists "payment_qr_admin_update" on storage.objects;
create policy "payment_qr_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'payment-qr' and public.is_admin());

drop policy if exists "payment_qr_admin_delete" on storage.objects;
create policy "payment_qr_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'payment-qr' and public.is_admin());
