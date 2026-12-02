-- Manual payments (GCash / bank transfer) — the replacement for hosted checkout.
--
-- The app can no longer onboard with a payment gateway (no SEC/BIR paperwork),
-- so a student sends the money themselves and uploads proof. The order lives in
-- the SAME `payments` table the card flow used: `provider = 'manual'`,
-- `status = 'pending'` until an admin approves. Approval goes through
-- `activate_payment()`, so scope/level/subject/specialization, stacking and the
-- season cut-off behave exactly like an online purchase — one grant rule, not two.
--
-- Extra columns hold the transfer details and where the proof image sits.
-- Idempotent: safe to run on the live database.

-- ---------------------------------------------------------------- 1. columns
alter table public.payments add column if not exists proof_path text;      -- storage object path in payment-proofs
alter table public.payments add column if not exists payer_name text;     -- name on the GCash / bank account
alter table public.payments add column if not exists payer_contact text;  -- mobile or email the student can be reached at
alter table public.payments add column if not exists customer_note text;  -- the student's own note with the transfer
alter table public.payments add column if not exists reviewed_at timestamptz;
alter table public.payments add column if not exists reviewed_by uuid;

create index if not exists payments_manual_pending_idx
  on public.payments (created_at desc)
  where provider = 'manual' and status = 'pending';

-- ------------------------------------------------------------- 2. proof files
-- Private bucket. The student uploads straight from the browser into their own
-- folder (`<user id>/<uuid>.<ext>`); nobody else can read it, and the admin
-- panel serves a short-lived signed URL instead of a public link.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'];

drop policy if exists "payment_proofs_insert_own" on storage.objects;
create policy "payment_proofs_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "payment_proofs_read_own" on storage.objects;
create policy "payment_proofs_read_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

drop policy if exists "payment_proofs_delete_own" on storage.objects;
create policy "payment_proofs_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'payment-proofs'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

-- ------------------------------------------------------------- 3. admin stats
-- "Pending payments" now counts the manual queue (plus any legacy payment_requests
-- rows still sitting there from the old flow).
create or replace function public.admin_stats()
returns json language sql security definer stable set search_path = public as $$
  select json_build_object(
    'pending_payments',
      (select count(*) from public.payments where provider = 'manual' and status = 'pending')
      + (select count(*) from public.payment_requests where status = 'pending'),
    'active_cse', (select count(*) from public.subscriptions where track = 'CSE' and status = 'active' and expires_at > now()),
    'active_let', (select count(*) from public.subscriptions where track = 'LET' and status = 'active' and expires_at > now()),
    'total_users', (select count(*) from public.profiles),
    'total_exams', (select count(*) from public.exams where is_active),
    'total_questions', (select count(*) from public.exam_questions)
  );
$$;

revoke execute on function public.admin_stats() from anon;
grant execute on function public.admin_stats() to authenticated;
