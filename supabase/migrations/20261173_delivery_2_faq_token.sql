-- 20261173_delivery_2_faq_token.sql
-- delivery-2 (16 December 2026, docs/delivery-2-report.md): THE DELIVERY FAQ'S PLAN NAMES AS A LIVE VALUE.
--
-- ✅ CLASSIFICATION: DATA, one faq_items row (fa000002-…-de01, "Can I offer delivery?"). Nothing else.
-- WHY: the answer typed "Pro and Unlimited" in plain text. The hourly FAQ translator refuses a translation that types a plan name
-- (plan names come from live values — lib/faq/translator.ts), so on 16 Dec 2026 04:31 57 of its 61 translations failed with
-- "the plan name … typed in". Every other plan answer names its plans with a token (…0019 "Yes, on {plansWith.whatsapp_replies}.").
-- The answer becomes "Yes, on {plansWith.delivery}. …": in English it shows EXACTLY the approved text ("Yes, on Pro and Unlimited."),
-- in another language the plans' own names, and lib/faq/check.ts passes in all 210 switched-on countries (checked with the live
-- catalogue and country rows). The rest of the answer is the approved text, byte for byte.
--
-- SELF-CHECK (rolls back on any surprise): exactly this row changed; it is published, show_in 'delivery'; the answer is the approved
-- text with only "Pro and Unlimited" replaced by the token.

set lock_timeout = '3s';

begin;

update public.faq_items
  set answer_en = replace(answer_en, 'Yes, on Pro and Unlimited.', 'Yes, on {plansWith.delivery}.'),
      updated_by = 'delivery-2'
  where id = 'fa000002-0000-4000-8000-00000000de01'
    and answer_en = 'Yes, on Pro and Unlimited. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode or address to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event.';

do $$
begin
  if (select count(*) from public.faq_items
        where id = 'fa000002-0000-4000-8000-00000000de01' and status = 'published' and show_in = 'delivery'
          and answer_en = 'Yes, on {plansWith.delivery}. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode or address to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event.') <> 1 then
    raise exception 'delivery-2 FAQ token: the row is not as expected, refusing';
  end if;
end $$;

commit;

-- VERIFY (read-only):
--   select answer_en, updated_by from public.faq_items where id = 'fa000002-0000-4000-8000-00000000de01';
