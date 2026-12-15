-- 20261170_deals_1.sql
-- deals-1 (15 December 2026, docs/deals-1-report.md): DEAL SLOTS WITH A QUANTITY AND SUB-CATEGORIES.
--
-- ✅ CLASSIFICATION: ADDITIVE. Twelve new columns on bundles_db, nothing else. No existing row is changed in meaning:
--    • slot_N_qty      smallint NOT NULL DEFAULT 1, 1–20 — how many dishes the customer picks in slot N. Every existing deal
--                      reads 1 (a constant default: no table rewrite), which is exactly how every deal works today.
--    • slot_N_choices  jsonb NULL — what slot N may be filled from: an array of {"category_id": uuid} (a whole category,
--                      sub-categories added later included) and {"category_id": uuid, "subcategory_id": uuid} (that
--                      sub-category only). NULL = today's behaviour: the slot is slot_N_category, unchanged.
--    • slot_N_category is NOT touched and keeps its meaning. The app keeps it set to the slug of the slot's first chosen
--      category, so the DEPLOYED code (which reads only slot_N_category) keeps working on every deal.
--
-- No function, policy, trigger or other table changes. bundles_db's public read policy covers the new columns.
-- VERIFY AFTER APPLYING: the read-only block at the end of this file.

set lock_timeout = '3s';

begin;

alter table public.bundles_db add column if not exists slot_1_qty smallint not null default 1;
alter table public.bundles_db add column if not exists slot_2_qty smallint not null default 1;
alter table public.bundles_db add column if not exists slot_3_qty smallint not null default 1;
alter table public.bundles_db add column if not exists slot_4_qty smallint not null default 1;
alter table public.bundles_db add column if not exists slot_5_qty smallint not null default 1;
alter table public.bundles_db add column if not exists slot_6_qty smallint not null default 1;

alter table public.bundles_db add column if not exists slot_1_choices jsonb;
alter table public.bundles_db add column if not exists slot_2_choices jsonb;
alter table public.bundles_db add column if not exists slot_3_choices jsonb;
alter table public.bundles_db add column if not exists slot_4_choices jsonb;
alter table public.bundles_db add column if not exists slot_5_choices jsonb;
alter table public.bundles_db add column if not exists slot_6_choices jsonb;

alter table public.bundles_db drop constraint if exists bundles_db_slot_qty_chk;
alter table public.bundles_db add constraint bundles_db_slot_qty_chk check (
      slot_1_qty between 1 and 20 and slot_2_qty between 1 and 20 and slot_3_qty between 1 and 20
  and slot_4_qty between 1 and 20 and slot_5_qty between 1 and 20 and slot_6_qty between 1 and 20
);

alter table public.bundles_db drop constraint if exists bundles_db_slot_choices_chk;
alter table public.bundles_db add constraint bundles_db_slot_choices_chk check (
      (slot_1_choices is null or jsonb_typeof(slot_1_choices) = 'array')
  and (slot_2_choices is null or jsonb_typeof(slot_2_choices) = 'array')
  and (slot_3_choices is null or jsonb_typeof(slot_3_choices) = 'array')
  and (slot_4_choices is null or jsonb_typeof(slot_4_choices) = 'array')
  and (slot_5_choices is null or jsonb_typeof(slot_5_choices) = 'array')
  and (slot_6_choices is null or jsonb_typeof(slot_6_choices) = 'array')
);

comment on column public.bundles_db.slot_1_qty is 'deals-1: how many dishes the customer picks in slot 1 (1–20; 1 = as before)';
comment on column public.bundles_db.slot_1_choices is 'deals-1: [{category_id}|{category_id, subcategory_id}] — what slot 1 may be filled from; NULL = slot_1_category as before';

commit;

-- ── VERIFY (read only) ──────────────────────────────────────────────────────────────────────────────────────
-- select column_name, data_type, column_default, is_nullable from information_schema.columns
--   where table_schema = 'public' and table_name = 'bundles_db' and column_name ~ '^slot_[1-6]_(qty|choices)$' order by 1;
-- select count(*) filter (where slot_1_qty = 1 and slot_2_qty = 1 and slot_3_qty = 1 and slot_4_qty = 1 and slot_5_qty = 1 and slot_6_qty = 1
--                           and coalesce(slot_1_choices, slot_2_choices, slot_3_choices, slot_4_choices, slot_5_choices, slot_6_choices) is null) as unchanged,
--        count(*) as all_deals from public.bundles_db;
