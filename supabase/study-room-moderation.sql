-- ============================================================
-- STUDY ROOM MODERATION — per-room cooldown + user mutes
-- ============================================================
-- Idempotent. Run after supabase/study-rooms.sql.
--
-- Two controls an admin sets:
--   1. study_rooms.cooldown_seconds — after a student posts in THIS room they
--      must wait that many seconds before their next message in it. 0 = off.
--   2. study_room_mutes — a student is muted in one room (room_id) or in every
--      room (room_id null). muted_until null = until an admin unmutes them.
--
-- Enforcement is NOT the UI: public.study_room_post_check() is called by the
-- API route AND by the INSERT policy on study_room_messages, so a student who
-- posts straight to PostgREST with the anon key is refused the same way.
-- Admins bypass both.

alter table public.study_rooms
  add column if not exists cooldown_seconds int not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'study_rooms_cooldown_range'
  ) then
    alter table public.study_rooms
      add constraint study_rooms_cooldown_range
      check (cooldown_seconds between 0 and 3600);
  end if;
end $$;

create table if not exists public.study_room_mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  room_id uuid references public.study_rooms(id) on delete cascade,
  muted_until timestamptz,
  reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists study_room_mutes_user_idx on public.study_room_mutes (user_id);
create index if not exists study_room_mutes_room_idx on public.study_room_mutes (room_id);

alter table public.study_room_mutes enable row level security;

-- A student may read their OWN mute (so the composer can say why it is blocked);
-- everything else is admin-only. Writes always go through the service role.
drop policy if exists "study_room_mutes_read_own_or_admin" on public.study_room_mutes;
create policy "study_room_mutes_read_own_or_admin" on public.study_room_mutes
  for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "study_room_mutes_admin_all" on public.study_room_mutes;
create policy "study_room_mutes_admin_all" on public.study_room_mutes
  for all using (public.is_admin());

-- ------------------------------------------------------------
-- Can the caller post in this room right now?
-- ------------------------------------------------------------
-- Returns jsonb:
--   { ok: true, cooldown_seconds }                       -> allowed
--   { ok: false, code: 'unauthenticated' }
--   { ok: false, code: 'room_missing' }
--   { ok: false, code: 'muted', muted_until, reason }
--   { ok: false, code: 'cooldown', retry_after }          -> seconds to wait
drop function if exists public.study_room_post_check(uuid);
create function public.study_room_post_check(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cooldown int;
  v_last timestamptz;
  v_mute_until timestamptz;
  v_reason text;
  v_wait numeric;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select coalesce(r.cooldown_seconds, 0)
    into v_cooldown
    from public.study_rooms r
   where r.id = p_room_id and r.is_active = true;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'room_missing');
  end if;

  -- Admins moderate; they are never throttled or muted by their own tools.
  if public.is_admin() then
    return jsonb_build_object('ok', true, 'admin', true, 'cooldown_seconds', v_cooldown);
  end if;

  select m.muted_until, m.reason
    into v_mute_until, v_reason
    from public.study_room_mutes m
   where m.user_id = v_uid
     and (m.room_id is null or m.room_id = p_room_id)
     and (m.muted_until is null or m.muted_until > now())
   order by m.muted_until desc nulls first
   limit 1;

  if found then
    return jsonb_build_object(
      'ok', false,
      'code', 'muted',
      'muted_until', v_mute_until,
      'reason', v_reason
    );
  end if;

  if v_cooldown > 0 then
    select max(m.created_at)
      into v_last
      from public.study_room_messages m
     where m.room_id = p_room_id and m.user_id = v_uid;

    if v_last is not null then
      v_wait := extract(epoch from (v_last + make_interval(secs => v_cooldown) - now()));
      if v_wait > 0 then
        return jsonb_build_object(
          'ok', false,
          'code', 'cooldown',
          'retry_after', ceil(v_wait)::int,
          'cooldown_seconds', v_cooldown
        );
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'cooldown_seconds', v_cooldown);
end;
$$;

revoke execute on function public.study_room_post_check(uuid) from public, anon;
grant execute on function public.study_room_post_check(uuid) to authenticated;

-- ------------------------------------------------------------
-- Same rule on the table itself, so the API route is not the only gate.
-- ------------------------------------------------------------
drop policy if exists "study_room_messages_insert_own" on public.study_room_messages;
create policy "study_room_messages_insert_own" on public.study_room_messages
  for insert with check (
    auth.uid() = user_id
    and (public.study_room_post_check(room_id) ->> 'ok') = 'true'
  );
