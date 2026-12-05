-- ============================================================
-- CSE BANK: five-option items and figure items
--
-- The CSE papers are five-option (A-E) and the Analytical Ability practice
-- paper carries abstract-reasoning items whose *question is a picture*
-- (sequence of figures, five picture options). The LET bank is four-option, so
-- every question-returning RPC is re-created with two extra columns:
--
--   choice_e   the fifth option, NULL on every four-option LET item
--   image_url  a public Storage URL holding the figure for the item
--   image_alt  what the picture shows, for screen readers and SEO
--
-- Return types change, so each function is DROPPED before it is re-created
-- (Postgres refuses "create or replace" when the column list differs).
--
-- Idempotent: safe to re-run.
-- ============================================================

-- ---------------------------------------------------------------- columns
alter table public.exam_questions
  add column if not exists choice_e text,
  add column if not exists image_url text,
  add column if not exists image_alt text;

-- The answer key may now point at E.
alter table public.question_keys drop constraint if exists question_keys_correct_choice_check;
alter table public.question_keys drop constraint if exists question_keys_correct_choice_chk;
alter table public.question_keys
  add constraint question_keys_correct_choice_check
  check (correct_choice in ('A','B','C','D','E'));

-- ------------------------------------------------------------- start_set_mock
drop function if exists public.start_set_mock(uuid, boolean);

create function public.start_set_mock(p_set_id uuid, p_practice boolean default false)
returns table(
  id uuid, order_index int, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
  image_url text, image_alt text,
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
    choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
    image_url text, image_alt text,
    subject text, subtopic text, bucket text
  ) on commit drop;
  truncate set_paper;

  insert into set_paper (id, ord, question_text, choice_a, choice_b, choice_c, choice_d, choice_e,
                         image_url, image_alt, subject, subtopic, bucket)
  select q.id, q.item_no, q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
         q.image_url, q.image_alt, q.subject, q.subtopic, q.bucket
    from public.exam_questions q
   where q.set_id = p_set_id and q.is_active;
  select count(*) into v_n from set_paper;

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

      insert into set_paper (id, ord, question_text, choice_a, choice_b, choice_c, choice_d, choice_e,
                             image_url, image_alt, subject, subtopic, bucket)
      select f.id, v_n + f.rn, f.question_text, f.choice_a, f.choice_b, f.choice_c, f.choice_d, f.choice_e,
             f.image_url, f.image_alt, f.subject, f.subtopic, f.bucket
        from (
          select q.id, row_number() over (order by random()) as rn,
                 q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
                 q.image_url, q.image_alt, q.subject, q.subtopic, q.bucket
            from public.exam_questions q
           where q.is_active
             and q.track = v_sets.track
             and q.subject = v_sets.subject
             and q.specialization is not distinct from v_sets.specialization
             and q.bucket = b
             and q.set_id is distinct from p_set_id
             and not exists (select 1 from set_paper p where p.id = q.id)
           order by random()
           limit need
        ) f
      on conflict (id) do nothing;
      select count(*) into v_n from set_paper;
    end loop;
  end if;

  if v_n < v_target then
    insert into set_paper (id, ord, question_text, choice_a, choice_b, choice_c, choice_d, choice_e,
                           image_url, image_alt, subject, subtopic, bucket)
    select f.id, v_n + f.rn, f.question_text, f.choice_a, f.choice_b, f.choice_c, f.choice_d, f.choice_e,
           f.image_url, f.image_alt, f.subject, f.subtopic, f.bucket
      from (
        select q.id, row_number() over (order by random()) as rn,
               q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
               q.image_url, q.image_alt, q.subject, q.subtopic, q.bucket
          from public.exam_questions q
         where q.is_active
           and q.track = v_sets.track
           and q.subject = v_sets.subject
           and q.specialization is not distinct from v_sets.specialization
           and q.set_id is distinct from p_set_id
           and not exists (select 1 from set_paper p where p.id = q.id)
         order by random()
         limit v_target - v_n
      ) f
    on conflict (id) do nothing;
  end if;

  return query
    select p.id, (row_number() over (order by random()))::int,
           p.question_text, p.choice_a, p.choice_b, p.choice_c, p.choice_d, p.choice_e,
           p.image_url, p.image_alt,
           p.subject, p.subtopic, p.bucket,
           case when p_practice then k.correct_choice else null end,
           case when p_practice then k.explanation else null end
      from set_paper p
      join public.question_keys k on k.question_id = p.id;
end $$;

grant execute on function public.start_set_mock(uuid, boolean) to authenticated;

-- ------------------------------------------------------------------ start_mock
drop function if exists public.start_mock(uuid);

create function public.start_mock(p_exam_id uuid)
returns table(
  id uuid, order_index int, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
  image_url text, image_alt text,
  subject text, subtopic text
) language plpgsql security definer set search_path = public as $$
declare v public.exams%rowtype;
begin
  select e.* into v from public.exams e where e.id = p_exam_id;
  if not found then return; end if;
  if not (v.is_active or public.is_admin()) then return; end if;
  if not (public.is_admin() or v.is_free_preview or public.user_has_active_sub(v.track)) then
    return;
  end if;

  if exists (select 1 from public.exam_questions q where q.exam_id = p_exam_id and q.is_active) then
    return query
      select q.id, q.order_index, q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
             q.image_url, q.image_alt, q.subject, q.subtopic
        from public.exam_questions q
       where q.exam_id = p_exam_id and q.is_active
         and (v.is_free_preview or public.user_can_access(q.track, q.level, q.subject, q.specialization))
       order by q.order_index
       limit coalesce(nullif(v.question_count, 0), 100000);
    return;
  end if;

  return query
    select q.id,
           (row_number() over (order by random()))::int,
           q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
           q.image_url, q.image_alt, q.subject, q.subtopic
      from public.exam_questions q
     where q.is_active
       and q.exam_id is null
       and q.track = v.track
       and (v.level = 'both' or q.level = 'both' or q.level = v.level)
       and (v.subjects is null or cardinality(v.subjects) = 0 or q.subject = any(v.subjects))
       and (v.specialization is null or q.specialization = v.specialization)
       and (coalesce(v.difficulty, 0) = 0 or q.difficulty = v.difficulty)
       and (v.is_free_preview = false or q.is_free = true)
       and (public.user_can_access(q.track, q.level, q.subject, q.specialization) or v.is_free_preview)
     order by random()
     limit coalesce(nullif(v.question_count, 0), 100000);
end $$;

grant execute on function public.start_mock(uuid) to authenticated;

-- --------------------------------------------------------- start_practice_exam
drop function if exists public.start_practice_exam(uuid);

create function public.start_practice_exam(p_exam_id uuid)
returns table(
  id uuid, order_index int, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
  image_url text, image_alt text,
  correct_choice text, explanation text, subject text, subtopic text
) language plpgsql security definer set search_path = public as $$
declare v public.exams%rowtype;
begin
  select e.* into v from public.exams e where e.id = p_exam_id;
  if not found then return; end if;
  if not (v.is_active or public.is_admin()) then return; end if;
  if not (public.is_admin() or v.is_free_preview or public.user_has_active_sub(v.track)) then
    return;
  end if;

  if exists (select 1 from public.exam_questions q where q.exam_id = p_exam_id and q.is_active) then
    return query
      select q.id, q.order_index, q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
             q.image_url, q.image_alt,
             k.correct_choice, k.explanation, q.subject, q.subtopic
        from public.exam_questions q
        join public.question_keys k on k.question_id = q.id
       where q.exam_id = p_exam_id and q.is_active
         and (v.is_free_preview or public.user_can_access(q.track, q.level, q.subject, q.specialization))
       order by q.order_index
       limit coalesce(nullif(v.question_count, 0), 100000);
    return;
  end if;

  return query
    select q.id,
           (row_number() over (order by random()))::int,
           q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
           q.image_url, q.image_alt,
           k.correct_choice, k.explanation, q.subject, q.subtopic
      from public.exam_questions q
      join public.question_keys k on k.question_id = q.id
     where q.is_active
       and q.exam_id is null
       and q.track = v.track
       and (v.level = 'both' or q.level = 'both' or q.level = v.level)
       and (v.subjects is null or cardinality(v.subjects) = 0 or q.subject = any(v.subjects))
       and (v.specialization is null or q.specialization = v.specialization)
       and (coalesce(v.difficulty, 0) = 0 or q.difficulty = v.difficulty)
       and (v.is_free_preview = false or q.is_free = true)
       and (public.user_can_access(q.track, q.level, q.subject, q.specialization) or v.is_free_preview)
     order by random()
     limit coalesce(nullif(v.question_count, 0), 100000);
end $$;

grant execute on function public.start_practice_exam(uuid) to authenticated;

-- ------------------------------------------------------------ start_timed_drill
drop function if exists public.start_timed_drill(text, text, text[], text, int, int);

create function public.start_timed_drill(
  p_track text,
  p_level text default 'both',
  p_subjects text[] default null,
  p_specialization text default null,
  p_limit int default 50,
  p_difficulty int default 0
) returns table(
  id uuid, order_index int, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
  image_url text, image_alt text,
  subject text, subtopic text
) language plpgsql security definer set search_path = public as $$
begin
  if not public.bank_access(p_track) then return; end if;
  return query
    select q.id, (row_number() over (order by random()))::int,
           q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
           q.image_url, q.image_alt, q.subject, q.subtopic
      from public.exam_questions q
     where q.is_active
       and q.track = p_track
       and (p_level is null or p_level = 'both' or q.level = 'both' or q.level = p_level)
       and (p_subjects is null or cardinality(p_subjects) = 0 or q.subject = any(p_subjects))
       and (
         p_specialization is null
         or q.specialization = p_specialization
         or (q.specialization is null and q.subject <> 'Specialization')
       )
       and (coalesce(p_difficulty, 0) = 0 or q.difficulty = p_difficulty)
       and public.user_can_access(q.track, q.level, q.subject, q.specialization)
     order by random()
     limit greatest(1, least(coalesce(p_limit, 50), 500));
end $$;

grant execute on function public.start_timed_drill(text, text, text[], text, int, int) to authenticated;

-- ------------------------------------------------------------------ draw_drill
drop function if exists public.draw_drill(text, text, text[], text, int, int);

create function public.draw_drill(
  p_track text,
  p_level text default 'both',
  p_subjects text[] default null,
  p_specialization text default null,
  p_limit int default 20,
  p_difficulty int default 0
) returns table(
  id uuid, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
  image_url text, image_alt text,
  correct_choice text, explanation text, subject text, subtopic text
) language plpgsql security definer set search_path = public as $$
begin
  if not public.bank_access(p_track) then return; end if;
  return query
    select q.id, q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
           q.image_url, q.image_alt,
           k.correct_choice, k.explanation, q.subject, q.subtopic
      from public.exam_questions q
      join public.question_keys k on k.question_id = q.id
     where q.is_active
       and q.track = p_track
       and (p_level is null or p_level = 'both' or q.level = 'both' or q.level = p_level)
       and (p_subjects is null or cardinality(p_subjects) = 0 or q.subject = any(p_subjects))
       and (
         p_specialization is null
         or q.specialization = p_specialization
         or (q.specialization is null and q.subject <> 'Specialization')
       )
       and (coalesce(p_difficulty, 0) = 0 or q.difficulty = p_difficulty)
       and public.user_can_access(q.track, q.level, q.subject, q.specialization)
     order by random()
     limit greatest(1, least(coalesce(p_limit, 20), 500));
end $$;

grant execute on function public.draw_drill(text, text, text[], text, int, int) to authenticated;

-- -------------------------------------------------------------- draw_flashcards
drop function if exists public.draw_flashcards(text, text, text[], text, int, text);

create function public.draw_flashcards(
  p_track text,
  p_level text default 'both',
  p_subjects text[] default null,
  p_specialization text default null,
  p_limit int default 30,
  p_mode text default 'new'
) returns table(
  id uuid, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
  image_url text, image_alt text,
  correct_choice text, explanation text, subject text, subtopic text,
  seen boolean, last_correct boolean
) language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if not public.bank_access(p_track) then return; end if;
  return query
    select q.id, q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
           q.image_url, q.image_alt,
           k.correct_choice, k.explanation, q.subject, q.subtopic,
           (sp.user_id is not null), sp.last_correct
      from public.exam_questions q
      join public.question_keys k on k.question_id = q.id
      left join public.study_progress sp
             on sp.question_id = q.id and sp.user_id = v_uid
     where q.is_active
       and q.track = p_track
       and (p_level is null or p_level = 'both' or q.level = 'both' or q.level = p_level)
       and (p_subjects is null or cardinality(p_subjects) = 0 or q.subject = any(p_subjects))
       and (
         p_specialization is null
         or q.specialization = p_specialization
         or (q.specialization is null and q.subject <> 'Specialization')
       )
       and (
         p_mode = 'all'
         or (p_mode = 'new' and sp.user_id is null)
         or (p_mode = 'seen' and sp.user_id is not null)
         or (p_mode = 'missed' and sp.wrong > 0 and coalesce(sp.last_correct, false) = false)
       )
       and public.user_can_access(q.track, q.level, q.subject, q.specialization)
     order by (sp.user_id is not null), random()
     limit greatest(1, least(coalesce(p_limit, 30), 500));
end $$;

grant execute on function public.draw_flashcards(text, text, text[], text, int, text) to authenticated;

-- ---------------------------------------------------------------- draw_mistakes
drop function if exists public.draw_mistakes(text, text, int);

create function public.draw_mistakes(
  p_track text,
  p_level text default 'both',
  p_limit int default 20
) returns table(
  id uuid, question_text text,
  choice_a text, choice_b text, choice_c text, choice_d text, choice_e text,
  image_url text, image_alt text,
  correct_choice text, explanation text, subject text, subtopic text,
  times_wrong int
) language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.bank_access(p_track) then return; end if;
  return query
    select q.id, q.question_text, q.choice_a, q.choice_b, q.choice_c, q.choice_d, q.choice_e,
           q.image_url, q.image_alt,
           k.correct_choice, k.explanation, q.subject, q.subtopic, sp.wrong
      from public.study_progress sp
      join public.exam_questions q on q.id = sp.question_id and q.is_active
      join public.question_keys k on k.question_id = q.id
     where sp.user_id = v_uid
       and sp.wrong > 0
       and q.track = p_track
       and (p_level is null or p_level = 'both' or q.level = 'both' or q.level = p_level)
       and public.user_can_access(q.track, q.level, q.subject, q.specialization)
     order by sp.wrong desc, random()
     limit greatest(1, least(coalesce(p_limit, 20), 200));
end $$;

grant execute on function public.draw_mistakes(text, text, int) to authenticated;

-- ------------------------------------------------------------------- storage
-- Figure items live in a public bucket: a student's browser must be able to
-- load the picture without a signed URL per render.
insert into storage.buckets (id, name, public)
values ('question-media', 'question-media', true)
on conflict (id) do update set public = true;

-- ------------------------------------------------------------- reading books
-- The CSE shelf has division-scoped books (Analytical is Professional only,
-- Clerical is Sub-Professional only), so a book's level may now be either CSE
-- division as well as the LET ones.
alter table public.reading_books drop constraint if exists reading_books_level_check;
alter table public.reading_books
  add constraint reading_books_level_check
  check (level in ('both','elementary','secondary','professional','subprofessional'));

-- The shelf now holds two exams, so it has to say which one a book belongs to.
drop function if exists public.reading_shelf();

create function public.reading_shelf()
returns table (
  id uuid, title text, slug text, track text, subject text, specialization text, level text,
  volume int, word_count int, section_count int, part_count int, description text,
  order_index int, readable int, completed int
) language sql security definer stable set search_path = public as $$
  select b.id, b.title, b.slug, b.track, b.subject, b.specialization, b.level, b.volume,
         b.word_count, b.section_count, b.part_count, b.description, b.order_index,
         (select count(*)::int from public.reading_sections s where s.book_id = b.id
            and (s.is_free or public.is_admin()
                 or public.user_has_active_sub(b.track)))::int,
         (select count(*)::int from public.reading_progress p
            join public.reading_sections s on s.id = p.section_id
           where s.book_id = b.id and p.user_id = auth.uid()
             and p.completed_at is not null)::int
    from public.reading_books b
   where b.is_published
   order by b.track, b.order_index, b.volume;
$$;

grant execute on function public.reading_shelf() to authenticated, anon;
