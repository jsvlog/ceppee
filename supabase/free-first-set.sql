-- ============================================================
-- FIRST SET FREE (2026-12)
--
-- Set 1 of every paper — each CSE category, Gen Ed, Prof Ed and every majorship —
-- is playable without a pass. It is the "first mock is free" teaser: a student
-- who has not paid can sit one full 150-item paper, see the explanations in
-- practice mode and decide before buying.
--
-- The rule lives in ONE place, start_set_mock: `v_sets.set_no = 1` bypasses both
-- the track gate and the per-row user_can_access() predicate. Set 2 and up are
-- unchanged, and a paid pass keeps its paper at 150 items.
--
-- The page (/exam/set/[setId]) and the campaign map (buildCampaignRegions) mirror
-- this: set 1 is never rendered locked. Change all three together.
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
  -- The FIRST paper of every subject / majorship is free: set 1 of any paper
  -- opens without a pass, which is the "first mock free" teaser. The rows
  -- below carry the same exception, or the paper would draw zero items.
  if not (public.is_admin() or v_sets.set_no = 1 or public.bank_access(v_sets.track)) then return; end if;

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
     and (public.user_can_access(q.track, q.level, q.subject, q.specialization) or v_sets.set_no = 1);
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
             and (public.user_can_access(q.track, q.level, q.subject, q.specialization) or v_sets.set_no = 1)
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
           and (public.user_can_access(q.track, q.level, q.subject, q.specialization) or v_sets.set_no = 1)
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
