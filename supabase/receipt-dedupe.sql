-- ============================================================
-- RECEIPT FINGERPRINTS (2026-12)
--
-- The reference number is optional (it is friction at checkout), so the only
-- thing that can prove two orders are the SAME payment is the receipt image.
-- The browser hashes the file before uploading:
--
--   proof_sha256  exact duplicate — the same bytes filed twice
--   proof_phash   perceptual (64-bit dHash) — catches a re-saved / re-screenshotted
--                 copy of the same receipt, which sha256 cannot
--
-- The admin "Receipts" tab groups manual payments by these and by a shared
-- reference number, and shows every account that filed the same image.
-- Idempotent.
-- ============================================================

alter table public.payments add column if not exists proof_sha256 text;
alter table public.payments add column if not exists proof_phash text;
alter table public.payments add column if not exists proof_scanned_at timestamptz;

create index if not exists payments_proof_sha_idx
  on public.payments (proof_sha256) where proof_sha256 is not null;
create index if not exists payments_proof_phash_idx
  on public.payments (proof_phash) where proof_phash is not null;
create index if not exists payments_reference_idx
  on public.payments (reference_number) where reference_number is not null;
