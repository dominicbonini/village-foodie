-- 20261200_reports_one_2.sql
-- reports-one-2 (29 December 2026, docs/reports-one-2-report.md §3): the PRIVATE storage bucket `report-pdfs` for the apps' Sales summary
-- PDF. Neither app shell prints or saves a downloaded file, so on a phone where the share sheet can't take the file, the app sends it to
-- the server (Manage action summary_pdf_link) and opens a 15-minute link in the phone's browser (lib/reports/summary-pdf-store.ts).
--
-- ✅ ADDITIVE: one new bucket. public = false and NO policy on storage.objects for it, so anon / authenticated can neither read, list nor
--    write it — only the service role. 3 MB a file, PDFs only. Files are removed after an hour (on the truck's next summary) and swept
--    daily (app/api/cron/order-retention). No table, no row of any existing table, no function changes.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-pdfs', 'report-pdfs', false, 3145728, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

do $$ begin
  if not exists (select 1 from storage.buckets where id = 'report-pdfs' and public = false and file_size_limit = 3145728) then
    raise exception 'reports-one-2 self-check: the report-pdfs bucket is missing or public';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and (qual ilike '%report-pdfs%' or with_check ilike '%report-pdfs%')) then
    raise exception 'reports-one-2 self-check: a storage policy names report-pdfs (it must have none)';
  end if;
end $$;

commit;
