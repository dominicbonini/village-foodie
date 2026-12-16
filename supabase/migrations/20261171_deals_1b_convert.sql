-- 20261171_deals_1b_convert.sql
-- deals-1b (16 December 2026, docs/deals-1b-report.md): CONVERT THE EXISTING DEALS TO THE NEW SLOT SYSTEM (Dominic approved, 16 Dec).
--
-- ✅ CLASSIFICATION: DATA, bundles_db only. For every deal, each USED slot (slot_N_category not blank) whose slot_N_choices is
--    NULL gets slot_N_choices = [{"category_id": <the category of the SAME truck whose slug = slot_N_category>}].
--    • slot_N_qty is not touched (every such slot reads 1).
--    • slot_N_category is not touched — the DEPLOYED code reads only slot_N_category and keeps working on every deal.
--    • A slot that already has choices (the deals-1 test deals on test-truck) is not touched.
--    • Deals with no used slot (LE ROI DU CHURRASCO's three) are not touched (Dominic, 16 Dec: leave them as they are).
--    • Pizzeria Gusto and Pizza Pasta Mondo On Tour have no deals (step 0); nothing here names them.
--
-- 🔴 THE ONE KNOWN DELETED-CATEGORY REFERENCE (Dominic's decision A, 16 Dec): App Tester's "Dough Balls + Drink"
--    (bundle d0000001-0000-4000-8000-00000000a002) slot 1 is "dough-balls", whose category 6528c82e-bc10-4ce1-a08d-508803aee053 is
--    deleted (is_active = false). It is converted to point at that deleted category, so the deal hides itself with the existing
--    Manage warning until the slot is changed. The self-check allows exactly this one reference and nothing else.
--
-- SELF-CHECK (rolls the whole transaction back on any surprise):
--    (a) the row count of bundles_db is unchanged;
--    (b) no used slot has NULL choices;
--    (c) every choice of every slot names a category of the deal's OWN truck that is live — except the one known reference above;
--    (d) every slot converted here points at a category whose slug equals its slot_N_category, and holds exactly one choice;
--    (e) slot_N_category, slot_N_qty and every choices value that was already set are byte-for-byte unchanged;
--    (f) exactly the four expected deals changed, with eight slots between them (Old Style Duo on test-truck, App Tester's three);
--    (g) no truck has two categories with the same slug among the slugs used by a converted slot (no ambiguous match).
-- VERIFY AFTER APPLYING: the read-only block at the end of this file.

set lock_timeout = '3s';

begin;

create temp table deals_1b_before on commit drop as
  select id, truck_id,
         array[slot_1_category, slot_2_category, slot_3_category, slot_4_category, slot_5_category, slot_6_category] as cats,
         array[slot_1_qty, slot_2_qty, slot_3_qty, slot_4_qty, slot_5_qty, slot_6_qty] as qtys,
         array[slot_1_choices, slot_2_choices, slot_3_choices, slot_4_choices, slot_5_choices, slot_6_choices] as choices
  from public.bundles_db;

-- (g) before writing: an ambiguous slug match would make the update below pick an arbitrary category.
do $$
declare n int;
begin
  select count(*) into n from (
    select b.id, s.n
    from deals_1b_before b
    cross join lateral generate_subscripts(b.cats, 1) as s(n)
    join public.menu_categories c on c.truck_id = b.truck_id and c.slug = b.cats[s.n]
    where nullif(btrim(b.cats[s.n]), '') is not null and b.choices[s.n] is null
    group by b.id, s.n having count(*) > 1
  ) amb;
  if n > 0 then raise exception 'deals-1b self-check (g): % slot(s) match more than one category by slug', n; end if;
end $$;

update public.bundles_db b set slot_1_choices = jsonb_build_array(jsonb_build_object('category_id', c.id))
  from public.menu_categories c
  where b.slot_1_choices is null and nullif(btrim(b.slot_1_category), '') is not null and c.truck_id = b.truck_id and c.slug = b.slot_1_category;
update public.bundles_db b set slot_2_choices = jsonb_build_array(jsonb_build_object('category_id', c.id))
  from public.menu_categories c
  where b.slot_2_choices is null and nullif(btrim(b.slot_2_category), '') is not null and c.truck_id = b.truck_id and c.slug = b.slot_2_category;
update public.bundles_db b set slot_3_choices = jsonb_build_array(jsonb_build_object('category_id', c.id))
  from public.menu_categories c
  where b.slot_3_choices is null and nullif(btrim(b.slot_3_category), '') is not null and c.truck_id = b.truck_id and c.slug = b.slot_3_category;
update public.bundles_db b set slot_4_choices = jsonb_build_array(jsonb_build_object('category_id', c.id))
  from public.menu_categories c
  where b.slot_4_choices is null and nullif(btrim(b.slot_4_category), '') is not null and c.truck_id = b.truck_id and c.slug = b.slot_4_category;
update public.bundles_db b set slot_5_choices = jsonb_build_array(jsonb_build_object('category_id', c.id))
  from public.menu_categories c
  where b.slot_5_choices is null and nullif(btrim(b.slot_5_category), '') is not null and c.truck_id = b.truck_id and c.slug = b.slot_5_category;
update public.bundles_db b set slot_6_choices = jsonb_build_array(jsonb_build_object('category_id', c.id))
  from public.menu_categories c
  where b.slot_6_choices is null and nullif(btrim(b.slot_6_category), '') is not null and c.truck_id = b.truck_id and c.slug = b.slot_6_category;

do $$
declare
  n_before int; n_after int; n int;
  changed_ids text; changed_slots int;
  known_bundle constant uuid := 'd0000001-0000-4000-8000-00000000a002';
  known_cat    constant uuid := '6528c82e-bc10-4ce1-a08d-508803aee053';
begin
  -- (a)
  select count(*) into n_before from deals_1b_before;
  select count(*) into n_after from public.bundles_db;
  if n_before <> n_after then raise exception 'deals-1b self-check (a): row count % → %', n_before, n_after; end if;

  -- (b)
  select count(*) into n from public.bundles_db b
    cross join lateral (values (b.slot_1_category, b.slot_1_choices), (b.slot_2_category, b.slot_2_choices), (b.slot_3_category, b.slot_3_choices),
                               (b.slot_4_category, b.slot_4_choices), (b.slot_5_category, b.slot_5_choices), (b.slot_6_category, b.slot_6_choices)) v(cat, ch)
    where nullif(btrim(v.cat), '') is not null and v.ch is null;
  if n > 0 then raise exception 'deals-1b self-check (b): % used slot(s) still have NULL choices', n; end if;

  -- (c)
  select count(*) into n from public.bundles_db b
    cross join lateral (values (b.slot_1_choices), (b.slot_2_choices), (b.slot_3_choices), (b.slot_4_choices), (b.slot_5_choices), (b.slot_6_choices)) v(ch)
    cross join lateral jsonb_array_elements(coalesce(v.ch, '[]'::jsonb)) e(choice)
    left join public.menu_categories c on c.id::text = e.choice->>'category_id' and c.truck_id = b.truck_id
    where (c.id is null or c.is_active is not true)
      and not coalesce(b.id = known_bundle and c.id = known_cat, false);
  if n > 0 then raise exception 'deals-1b self-check (c): % choice(s) name a missing, foreign or deleted category', n; end if;
  select count(*) into n from public.bundles_db b
    where b.id = known_bundle and b.slot_1_choices = jsonb_build_array(jsonb_build_object('category_id', known_cat));
  if n <> 1 then raise exception 'deals-1b self-check (c): the known Dough Balls + Drink reference is not as expected'; end if;

  -- (d), (e), (f)
  select count(*), string_agg(distinct a.id::text, ',' order by a.id::text) into changed_slots, changed_ids
    from deals_1b_before o
    join public.bundles_db a on a.id = o.id
    cross join lateral generate_subscripts(o.cats, 1) as s(n)
    where o.choices[s.n] is distinct from (array[a.slot_1_choices, a.slot_2_choices, a.slot_3_choices, a.slot_4_choices, a.slot_5_choices, a.slot_6_choices])[s.n];

  select count(*) into n
    from deals_1b_before o
    join public.bundles_db a on a.id = o.id
    cross join lateral generate_subscripts(o.cats, 1) as s(n)
    cross join lateral (select (array[a.slot_1_choices, a.slot_2_choices, a.slot_3_choices, a.slot_4_choices, a.slot_5_choices, a.slot_6_choices])[s.n] as ch) x
    where o.choices[s.n] is distinct from x.ch
      and (o.choices[s.n] is not null
           or jsonb_array_length(x.ch) <> 1
           or not exists (select 1 from public.menu_categories c where c.truck_id = a.truck_id and c.id::text = x.ch->0->>'category_id' and c.slug = o.cats[s.n]));
  if n > 0 then raise exception 'deals-1b self-check (d): % converted slot(s) are not one choice matching slot_N_category by slug', n; end if;

  select count(*) into n
    from deals_1b_before o join public.bundles_db a on a.id = o.id
    where o.truck_id is distinct from a.truck_id
       or o.cats is distinct from array[a.slot_1_category, a.slot_2_category, a.slot_3_category, a.slot_4_category, a.slot_5_category, a.slot_6_category]
       or o.qtys is distinct from array[a.slot_1_qty, a.slot_2_qty, a.slot_3_qty, a.slot_4_qty, a.slot_5_qty, a.slot_6_qty];
  if n > 0 then raise exception 'deals-1b self-check (e): % deal(s) changed slot_N_category, slot_N_qty or truck', n; end if;

  if changed_slots <> 8 or changed_ids is distinct from
     '9545e6d6-a30a-402a-b03c-11a8ad87143d,d0000001-0000-4000-8000-00000000a001,d0000001-0000-4000-8000-00000000a002,d0000001-0000-4000-8000-00000000a003'
  then raise exception 'deals-1b self-check (f): changed % slot(s) on [%], expected 8 on the four known deals', changed_slots, changed_ids; end if;

  raise notice 'deals-1b self-check passed: % deals, 8 slots converted on 4 deals', n_after;
end $$;

commit;

-- ── VERIFY (read only) ──────────────────────────────────────────────────────────────────────────────────────
-- select b.truck_id, b.name, v.n, v.cat, v.ch, c.name as category, c.is_active
--   from public.bundles_db b
--   cross join lateral (values (1, b.slot_1_category, b.slot_1_choices), (2, b.slot_2_category, b.slot_2_choices), (3, b.slot_3_category, b.slot_3_choices),
--                              (4, b.slot_4_category, b.slot_4_choices), (5, b.slot_5_category, b.slot_5_choices), (6, b.slot_6_category, b.slot_6_choices)) v(n, cat, ch)
--   left join public.menu_categories c on c.id::text = v.ch->0->>'category_id'
--   where nullif(btrim(v.cat), '') is not null order by 1, 2, 3;
-- select count(*) as all_deals,
--        count(*) filter (where (nullif(btrim(slot_1_category), '') is not null and slot_1_choices is null) or (nullif(btrim(slot_2_category), '') is not null and slot_2_choices is null)
--                            or (nullif(btrim(slot_3_category), '') is not null and slot_3_choices is null) or (nullif(btrim(slot_4_category), '') is not null and slot_4_choices is null)
--                            or (nullif(btrim(slot_5_category), '') is not null and slot_5_choices is null) or (nullif(btrim(slot_6_category), '') is not null and slot_6_choices is null)) as unconverted
--   from public.bundles_db;
