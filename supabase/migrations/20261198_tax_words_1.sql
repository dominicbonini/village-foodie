-- stamps-colour-1 (29 December 2026) — PROPOSED, NOT RUN. Waits on Dominic's answer (docs/stamps-colour-1-report.md §6).
--
-- country_settings.tax_label is the word every truck in that country sees for its tax: on the receipt, at checkout,
-- in Settings › Accounting ("{tax} rates") and in the accounting files. 162 enabled countries still carry the generic
-- placeholder 'Tax'. This replaces it with the word people actually use there, for the countries with a well-known
-- name for their VAT/GST. Countries with no VAT/GST (Hong Kong, Macao, Qatar, Kuwait, US territories, …) and small
-- territories whose word is unclear keep 'Tax'.
--
-- Only rows that still say exactly 'Tax' change, so anything already set by hand in Admin › Countries is kept.
-- Receipts already issued are not touched (they keep the label they were printed with).
begin;

update public.country_settings c
   set tax_label = w.word
  from (values
    -- Spanish-speaking Latin America
    ('AR', 'IVA'), ('BO', 'IVA'), ('CL', 'IVA'), ('CO', 'IVA'), ('CR', 'IVA'), ('EC', 'IVA'), ('GT', 'IVA'),
    ('NI', 'IVA'), ('PY', 'IVA'), ('SV', 'IVA'), ('UY', 'IVA'),
    ('HN', 'ISV'), ('PE', 'IGV'), ('DO', 'ITBIS'), ('PA', 'ITBMS'),
    -- Europe
    ('AD', 'IGI'), ('MC', 'TVA'), ('MD', 'TVA'), ('AL', 'TVSH'), ('BA', 'PDV'), ('ME', 'PDV'), ('RS', 'PDV'),
    ('MK', 'ДДВ'), ('UA', 'ПДВ'), ('IS', 'VSK'), ('TR', 'KDV'), ('IM', 'VAT'), ('JE', 'GST'),
    -- Asia and the Middle East
    ('IN', 'GST'), ('PK', 'GST'), ('KR', '부가세'), ('TW', '營業稅'), ('ID', 'PPN'), ('IL', 'מע״מ'), ('KZ', 'ҚҚС'),
    ('GE', 'დღგ'), ('AM', 'ԱԱՀ'), ('AZ', 'ƏDV'), ('UZ', 'QQS'), ('MN', 'НӨАТ'),
    ('LK', 'VAT'), ('BD', 'VAT'), ('NP', 'VAT'), ('KH', 'VAT'), ('LA', 'VAT'), ('SA', 'VAT'), ('BH', 'VAT'), ('OM', 'VAT'),
    -- Africa
    ('ZA', 'VAT'), ('EG', 'VAT'), ('NG', 'VAT'), ('TZ', 'VAT'), ('UG', 'VAT'), ('ZM', 'VAT'), ('ZW', 'VAT'),
    ('NA', 'VAT'), ('BW', 'VAT'), ('MU', 'VAT'), ('MA', 'TVA'), ('DZ', 'TVA'), ('TN', 'TVA'), ('SN', 'TVA'),
    -- Caribbean and Oceania
    ('JM', 'GCT'), ('TT', 'VAT'), ('BS', 'VAT'), ('FJ', 'VAT'), ('PG', 'GST')
  ) as w(code, word)
 where c.country_code = w.code
   and c.tax_label = 'Tax';

do $$ declare n int; begin
  select count(*) into n from public.country_settings where country_code in ('ZA', 'IN', 'TR', 'AR') and tax_label = 'Tax';
  if n > 0 then raise exception 'tax-words-1 self-check: % of ZA/IN/TR/AR still say Tax', n; end if;
end $$;

commit;
