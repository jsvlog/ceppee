-- One-line unlock for the CSE campaign.
--
-- exam_questions has a CHECK on `subject` listing the eight subjects the app
-- knows. The CSE campaign keeps each full mock paper under its own label,
-- "Mock Test", because a mock is not one of the four papers — it contains all of
-- them, and tagging its items with a real paper would leak 4,400 unreviewed
-- mock items into the subject drills.
--
-- This drops whichever subject check exists and re-adds it with "Mock Test" on
-- the list. NOT VALID means existing rows are not re-checked (nothing to fix),
-- only new writes are held to the wider list.

do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.exam_questions'::regclass
              and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%subject%'
  loop
    execute format('alter table public.exam_questions drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.exam_questions
  add constraint exam_questions_subject_chk
  check (subject in (
    'General Education', 'Professional Education', 'Specialization',
    'Verbal Ability', 'Numerical Ability', 'Analytical Ability',
    'Clerical Ability', 'General Information',
    'Mock Test'
  ))
  not valid;
