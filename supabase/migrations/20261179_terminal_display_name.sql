-- supabase/migrations/20261179_terminal_display_name.sql — repeat-events step 0 (22 December 2026, docs/repeat-events-report.md §0).
-- Dominic: "show Zettle as 'PayPal Point of Sale (Zettle)' without breaking the brand key or the {terminal.keep} token".
--
-- ✅ CLASSIFICATION: ONE NEW NULLABLE COLUMN + ONE ROW'S VALUE on public.card_terminal_brands (seo-wording-2, 20261177).
--   • `brand` stays the key ('Zettle') — nothing that names the row changes.
--   • `display_name` is what the FAQ shows ({terminal.keep}, lib/card-terminals.ts); null = the brand itself (SumUp, Square).
--   • No FAQ text changes: the card machine answer (…5003, migration 20261178, still to run after the deploy) says {terminal.keep},
--     and the token fills the names in. The code deployed today does not read this table at all.

set lock_timeout = '3s';

begin;

alter table public.card_terminal_brands
  add column if not exists display_name text
  check (display_name is null or length(btrim(display_name)) between 1 and 60);

update public.card_terminal_brands set display_name = 'PayPal Point of Sale (Zettle)', updated_at = now()
 where brand = 'Zettle';

do $$
declare n int; z text;
begin
  select count(*) into n from public.card_terminal_brands;
  select display_name into z from public.card_terminal_brands where brand = 'Zettle';
  if n <> 3 then raise exception 'terminal display name: expected 3 brands, found %', n; end if;
  if z is distinct from 'PayPal Point of Sale (Zettle)' then raise exception 'terminal display name: Zettle reads %', z; end if;
  if exists (select 1 from public.card_terminal_brands where brand <> 'Zettle' and display_name is not null) then
    raise exception 'terminal display name: only Zettle has a display name';
  end if;
end $$;

commit;
