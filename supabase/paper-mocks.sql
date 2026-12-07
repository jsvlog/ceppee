-- ============================================================
-- PAPER-SCOPED MOCKS (plans v4)
--
-- Two gaps the ₱299 pass had:
--
--  1. `start_set_mock` only checked bank_access(track) — the TRACK — so a
--     student who bought one paper could sit any set paper in the track, and a
--     direct RPC call skipped the page guard entirely. Every draw now goes
--     through user_can_access(), the same predicate drills, flashcards and
--     mocks use. Owning the paper still yields a full 150-item paper; not
--     owning it yields nothing.
--
--  2. There was no timed blueprint mock for a majorship — the hub listed Gen Ed
--     and Prof Ed only. One 150-item mock per majorship is inserted below,
--     keyed by exams.specialization (start_mock already filters on it), so a
--     ₱299 majorship pass gets the same "start timed mock" its Gen Ed / Prof Ed
--     peers get, and only for its own major.
--
-- Run whole: it drops and recreates start_set_mock, then upserts exam rows by
-- fixed id (idempotent).
-- ============================================================

-- ---------------------------------------------------------------- start_set_mock
drop function if exists public.start_set_mock(uuid, boolean);

create function public.start_set_mock(p_set_id uuid, p_practice boolean default false)
returns table(
  id uuid, order_index int, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text,
  subject text, subtopic text, bucket text,
  correct_choice text, explanation text
) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_sets public.question_sets%rowtype;
  v_target int := 150;
  v_n int;
  b text;
  need int;
begin
  select s.* into v_sets from public.question_sets s where s.id = p_set_id;
  if not found then return; end if;
  if not coalesce(v_sets.is_active, false) and not public.is_admin() then return; end if;
  if not (public.is_admin() or public.bank_access(v_sets.track)) then return; end if;

  create temp table if not exists set_paper (
    id uuid primary key, ord int, question_text text,
    choice_a text, choice_b text, choice_c text, choice_d text,
    subject text, subtopic text, bucket text
  ) on commit drop;
  truncate set_paper;

  -- 1. the set's own live items
  insert into set_paper (id, ord, question_text, choice_a, choice_b, choice_c, choice_d,
                         subject, subtopic, bucket)
  select q.id, q.item_no, q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d,
         q.subject, q.subtopic, q.bucket
    from public.exam_questions q
   where q.set_id = p_set_id and q.is_active
     and public.user_can_access(q.track, q.level, q.subject, q.specialization);
  select count(*) into v_n from set_paper;

  -- 2. per-bucket top-up from sibling sets of the same subject / majorship
  if v_n < v_target then
    foreach b in array array['easy', 'medium-hard', 'extremely-hard', 'pedagogical'] loop
      exit when v_n >= v_target;
      need := (case b
                 when 'easy' then v_sets.shape_easy
                 when 'medium-hard' then v_sets.shape_medium_hard
                 when 'extremely-hard' then v_sets.shape_extremely_hard
                 else v_sets.shape_pedagogical
               end
              - coalesce((select count(*) from set_paper p where p.bucket = b), 0));
      need := least(coalesce(need, 0), v_target - v_n);
      continue when need <= 0;

      insert into set_paper (id, ord, question_text, choice_a, choice_b, choice_c, choice_d,
                             subject, subtopic, bucket)
      select f.id, v_n + f.rn, f.question_text, f.choice_a, f.choice_b, f.choice_c, f.choice_d,
             f.subject, f.subtopic, f.bucket
        from (
          select q.id, row_number() over (order by random()) as rn,
                 q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d,
                 q.subject, q.subtopic, q.bucket
            from public.exam_questions q
           where q.is_active
             and q.track = v_sets.track
             and q.subject = v_sets.subject
             and q.specialization is not distinct from v_sets.specialization
             and q.bucket = b
             and q.set_id is distinct from p_set_id
             and public.user_can_access(q.track, q.level, q.subject, q.specialization)
             and not exists (select 1 from set_paper p where p.id = q.id)
           order by random()
           limit need
        ) f
      on conflict (id) do nothing;
      select count(*) into v_n from set_paper;
    end loop;
  end if;

  -- 3. that kind is exhausted in this subject: finish the paper from the rest of
  --    the same subject / majorship so it is still 150 items
  if v_n < v_target then
    insert into set_paper (id, ord, question_text, choice_a, choice_b, choice_c, choice_d,
                           subject, subtopic, bucket)
    select f.id, v_n + f.rn, f.question_text, f.choice_a, f.choice_b, f.choice_c, f.choice_d,
           f.subject, f.subtopic, f.bucket
      from (
        select q.id, row_number() over (order by random()) as rn,
               q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d,
               q.subject, q.subtopic, q.bucket
          from public.exam_questions q
         where q.is_active
           and q.track = v_sets.track
           and q.subject = v_sets.subject
           and q.specialization is not distinct from v_sets.specialization
           and q.set_id is distinct from p_set_id
           and public.user_can_access(q.track, q.level, q.subject, q.specialization)
           and not exists (select 1 from set_paper p where p.id = q.id)
         order by random()
         limit v_target - v_n
      ) f
    on conflict (id) do nothing;
  end if;

  -- 4. hand the paper back in a fresh random order
  return query
    select p.id, (row_number() over (order by random()))::int,
           p.question_text, p.choice_a, p.choice_b, p.choice_c, p.choice_d,
           p.subject, p.subtopic, p.bucket,
           case when p_practice then k.correct_choice else null end,
           case when p_practice then k.explanation else null end
      from set_paper p
      join public.question_keys k on k.question_id = p.id;
end $$;

grant execute on function public.start_set_mock(uuid, boolean) to authenticated;

-- ------------------------------------------------- majorship blueprint mocks
insert into public.exams
  (id, track, title, description, mode, duration_minutes, level, specialization,
   subjects, question_count, passing_pct, order_index, is_active)
values
  ('e1000000-0000-0000-0000-000000000020', 'LET', 'LET Secondary — Specialization: English',
   '150 items. The English specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'English', array['Specialization'], 150, 75, 20, true),
  ('e1000000-0000-0000-0000-000000000021', 'LET', 'LET Secondary — Specialization: Filipino',
   '150 items. The Filipino specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'Filipino', array['Specialization'], 150, 75, 21, true),
  ('e1000000-0000-0000-0000-000000000022', 'LET', 'LET Secondary — Specialization: Mathematics',
   '150 items. The Mathematics specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'Mathematics', array['Specialization'], 150, 75, 22, true),
  ('e1000000-0000-0000-0000-000000000023', 'LET', 'LET Secondary — Specialization: Science',
   '150 items. The Science specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'Science', array['Specialization'], 150, 75, 23, true),
  ('e1000000-0000-0000-0000-000000000024', 'LET', 'LET Secondary — Specialization: Social Science',
   '150 items. The Social Science specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'Social Science', array['Specialization'], 150, 75, 24, true),
  ('e1000000-0000-0000-0000-000000000025', 'LET', 'LET Secondary — Specialization: Physical Education',
   '150 items. The Physical Education specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'Physical Education', array['Specialization'], 150, 75, 25, true),
  ('e1000000-0000-0000-0000-000000000026', 'LET', 'LET Secondary — Specialization: Culture and Arts Education',
   '150 items. The Culture and Arts Education specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'Culture and Arts Education', array['Specialization'], 150, 75, 26, true),
  ('e1000000-0000-0000-0000-000000000027', 'LET', 'LET Secondary — Specialization: TLE',
   '150 items. The TLE specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'TLE', array['Specialization'], 150, 75, 27, true),
  ('e1000000-0000-0000-0000-000000000028', 'LET', 'LET Secondary — Specialization: Values Education',
   '150 items. The Values Education specialization paper, worth 40% of the Secondary LET. Randomised every attempt.',
   'mock', 180, 'secondary', 'Values Education', array['Specialization'], 150, 75, 28, true),
  ('e1000000-0000-0000-0000-000000000029', 'LET', 'LET Elementary — Specialization: Special Needs Education',
   '150 items. The Special Needs Education specialization paper, worth 40% of the Elementary LET. Randomised every attempt.',
   'mock', 180, 'elementary', 'Special Needs Education', array['Specialization'], 150, 75, 29, true),
  ('e1000000-0000-0000-0000-000000000030', 'LET', 'LET Elementary — Specialization: Early Childhood Education',
   '150 items. The Early Childhood Education specialization paper, worth 40% of the Elementary LET. Randomised every attempt.',
   'mock', 180, 'elementary', 'Early Childhood Education', array['Specialization'], 150, 75, 30, true)
on conflict (id) do update
  set title = excluded.title,
      description = excluded.description,
      mode = excluded.mode,
      duration_minutes = excluded.duration_minutes,
      level = excluded.level,
      specialization = excluded.specialization,
      subjects = excluded.subjects,
      question_count = excluded.question_count,
      passing_pct = excluded.passing_pct,
      order_index = excluded.order_index,
      is_active = excluded.is_active;
