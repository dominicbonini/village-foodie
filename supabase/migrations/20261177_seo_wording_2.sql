-- supabase/migrations/20261177_seo_wording_2.sql — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md).
-- Dominic's final SEO wording (~/Downloads/hatchgrab-seo-wording-v2.md), the database half that is safe before the deploy:
--   1. public.card_terminal_brands — the card terminal brands and the countries where each is sold, for the FAQ's "Can I keep my card
--      machine?" ({terminal.keep}, lib/faq/live-values.ts): "Name the terminal brands only in countries where they are sold". Each row
--      records its source and the day it was checked (the report §1 lists them). The display name is data, so "Zettle" can become
--      "PayPal Point of Sale" with one update when Dominic chooses (the report's question).
--   2. Four live FAQ answers, English only (section 3 of the wording; the translator does every other language, as always):
--      Android (…5007), QR code (…5011), Hatches Up (…5012, GB only) and the business types question AND answer (…5010).
--      ⚠️ The card machine answer (…5003) is NOT here: it uses {terminal.keep}, which the deployed code does not know, and the deployed
--      check would hide the question everywhere until the deploy. It is migration 20261178 — run it right AFTER the deploy.
--   The four duplicate drafts (…5002, …5004, …5005, …5006) stay drafts; nothing here touches them.
--
-- ✅ CLASSIFICATION: ADDITIVE + FOUR FAQ TEXTS. One new table (RLS on, no policy, nothing granted: service role only), three rows.
--    Four faq_items rows change their English text; no other row, no core table.
-- Self-check below: rolls the whole file back on any surprise.

set lock_timeout = '3s';

begin;

create temp table seo_wording_2_before on commit drop as
select (select count(*) from public.faq_items) as items,
       (select md5(string_agg(id::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
          from public.faq_items where id not in ('fa000002-0000-4000-8000-000000005007', 'fa000002-0000-4000-8000-000000005011',
                                                 'fa000002-0000-4000-8000-000000005012', 'fa000002-0000-4000-8000-000000005010')) as others_hash;

-- 1. The card terminal brands ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.card_terminal_brands (
  brand       text primary key check (length(btrim(brand)) between 1 and 40),
  position    integer not null,
  countries   text[] not null default '{}' check (array_to_string(countries, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'),
  source      text not null,
  checked_on  date not null,
  updated_at  timestamptz not null default now()
);
comment on table public.card_terminal_brands is 'seo-wording-2: card terminal brands and the countries where each is sold — the FAQ names a brand only there ({terminal.keep}).';
alter table public.card_terminal_brands enable row level security;
revoke all on public.card_terminal_brands from anon, authenticated;

insert into public.card_terminal_brands (brand, position, countries, source, checked_on) values
  ('SumUp', 10,
   array['AT','AU','BE','BG','BR','CA','CH','CL','CO','CY','CZ','DE','DK','EE','ES','FI','FR','GB','GR','HR','HU','IE','IT','LT','LU','LV','MX','NL','NO','PE','PL','PT','RO','SI','SK','US'],
   'sumup.com country selector (22 Dec 2026), less MT and SE (competitors.not_in_countries from the comparison research) and NZ (footer only)', '2026-12-22'),
  ('Zettle', 20,
   array['DE','DK','ES','FI','FR','GB','IT','MX','NL','NO','SE'],
   'zettle.com country pages selling a reader (22 Dec 2026); BR closed 10 Apr 2023. Zettle by PayPal is becoming PayPal Point of Sale', '2026-12-22'),
  ('Square', 30,
   array['AU','CA','ES','FR','GB','IE','JP','US'],
   'comparison research: Square''s active comparison entries (22 Dec 2026)', '2026-12-22')
on conflict (brand) do nothing;

-- 2. Four FAQ answers (section 3) ─────────────────────────────────────────────────────────────────────────────────────────────
update public.faq_items set
  answer_en = 'Yes. The kitchen screen runs in the Android app from Google Play, the iPad app from the App Store, or any web browser.',
  updated_at = now(), updated_by = 'seo-wording-2'
 where id = 'fa000002-0000-4000-8000-000000005007';

update public.faq_items set
  answer_en = 'Yes. Customers scan your QR code at the truck to order on their phone, so the queue moves faster. A plain QR code comes with every plan; branded QR codes are on {plansWith.branded_qr_code}.',
  updated_at = now(), updated_by = 'seo-wording-2'
 where id = 'fa000002-0000-4000-8000-000000005011';

update public.faq_items set
  answer_en = 'HatchGrab has no monthly fee on {payg.name} ({payg.fee} on online orders), costs {pro.price} a month on {pro.name} (first {pro.included} of online orders included, then {pro.fee}) or {unlimited.price} a month on {unlimited.name} with no HatchGrab fee on online orders. Walk-up orders never carry a HatchGrab fee, and card processing fees apply to online orders. See [the UK comparison page]({comparison.url}) for Hatches Up’s current fees, sources and checked dates.',
  updated_at = now(), updated_by = 'seo-wording-2'
 where id = 'fa000002-0000-4000-8000-000000005012';

update public.faq_items set
  question_en = 'Does it work for pizza vans, burger vans, coffee vans and other food trucks?',
  answer_en = 'Yes. HatchGrab suits every kind of mobile food business, from pizza, burger and coffee vans to street food stalls and festival caterers, whatever food you serve.',
  updated_at = now(), updated_by = 'seo-wording-2'
 where id = 'fa000002-0000-4000-8000-000000005010';

-- Self-check ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare b record;
begin
  select * into b from seo_wording_2_before;
  -- (a) the four rows changed, still published, show_in unchanged; no row added or removed
  if (select count(*) from public.faq_items) <> b.items
     or (select count(*) from public.faq_items where updated_by = 'seo-wording-2' and status = 'published') <> 4
     or (select string_agg(show_in, ',' order by id) from public.faq_items where updated_by = 'seo-wording-2') <> 'apps,all,all,country:GB' then
    raise exception 'seo-wording-2 self-check (a): expected the four FAQ rows changed and still published';
  end if;
  -- (b) no other row changed (the four drafts included)
  if (select md5(string_agg(id::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
        from public.faq_items where id not in ('fa000002-0000-4000-8000-000000005007', 'fa000002-0000-4000-8000-000000005011',
                                               'fa000002-0000-4000-8000-000000005012', 'fa000002-0000-4000-8000-000000005010'))
     is distinct from b.others_hash then
    raise exception 'seo-wording-2 self-check (b): another FAQ row changed';
  end if;
  -- (c) the brands: three rows, all three sold in GB, Zettle not in Brazil
  if (select count(*) from public.card_terminal_brands) <> 3
     or (select count(*) from public.card_terminal_brands where 'GB' = any(countries)) <> 3
     or exists (select 1 from public.card_terminal_brands where brand = 'Zettle' and 'BR' = any(countries)) then
    raise exception 'seo-wording-2 self-check (c): card_terminal_brands is not as expected';
  end if;
end $$;

commit;

-- ── VERIFY (read only) ──────────────────────────────────────────────────────────────────────────────────────
-- select right(id::text, 4), status, show_in, question_en, answer_en from public.faq_items where updated_by = 'seo-wording-2' order by id;
-- select brand, position, array_length(countries, 1), checked_on from public.card_terminal_brands order by position;
