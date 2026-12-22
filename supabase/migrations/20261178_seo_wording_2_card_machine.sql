-- supabase/migrations/20261178_seo_wording_2_card_machine.sql — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md).
-- ⛔ RUN AFTER THE DEPLOY THAT CARRIES seo-wording-2's CODE, NOT BEFORE.
-- The FAQ's "Can I keep my card machine?" (…5003), English only, with the brands named only where they are sold — {terminal.keep}
-- (lib/faq/live-values.ts; the brands: public.card_terminal_brands, migration 20261177). The code deployed before seo-wording-2 does
-- not know {terminal.keep}: its check would hide this question in every country until the deploy, so it waits for the deploy.
-- The translator then does every other language, as always.
--
-- ✅ CLASSIFICATION: ONE FAQ TEXT. One faq_items row changes its English answer; nothing else.

set lock_timeout = '3s';

begin;

create temp table seo_wording_2b_before on commit drop as
select (select md5(string_agg(id::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
          from public.faq_items where id <> 'fa000002-0000-4000-8000-000000005003') as others_hash;

do $$
begin
  if not exists (select 1 from public.card_terminal_brands) then
    raise exception 'seo-wording-2 (card machine): run 20261177 first';
  end if;
end $$;

update public.faq_items set
  answer_en = 'Yes. HatchGrab isn’t a till or card reader. {terminal.keep} Walk-up orders never carry a HatchGrab fee.',
  updated_at = now(), updated_by = 'seo-wording-2'
 where id = 'fa000002-0000-4000-8000-000000005003';

do $$
declare b record;
begin
  select * into b from seo_wording_2b_before;
  if (select count(*) from public.faq_items where id = 'fa000002-0000-4000-8000-000000005003' and status = 'published'
        and show_in = 'all' and answer_en like '%{terminal.keep}%') <> 1 then
    raise exception 'seo-wording-2 (card machine) self-check (a): the card machine answer is not as expected';
  end if;
  if (select md5(string_agg(id::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
        from public.faq_items where id <> 'fa000002-0000-4000-8000-000000005003') is distinct from b.others_hash then
    raise exception 'seo-wording-2 (card machine) self-check (b): another FAQ row changed';
  end if;
end $$;

commit;

-- ── VERIFY (read only) ──────────────────────────────────────────────────────────────────────────────────────
-- select question_en, answer_en, updated_at from public.faq_items where id = 'fa000002-0000-4000-8000-000000005003';
