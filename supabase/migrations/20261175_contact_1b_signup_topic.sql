-- supabase/migrations/20261175_contact_1b_signup_topic.sql — contact-1b (17 December 2026, docs/contact-1b-report.md).
-- THE CONTACT FORM'S "SIGNING UP OR GETTING SET UP" TOPIC: contact_messages.topic may now also be 'signup' (lib/contact.ts
-- CONTACT_TOPICS, where it is the first topic). Approved by Dominic (contact-1b, Q1 A: run now, before the deploy — today's live code
-- never sends 'signup', so widening the list first is safe).
--
-- ✅ CLASSIFICATION: ADDITIVE, SCHEMA ONLY. The topic check gains one value; every existing value stays allowed. No row changes.
--    The other check, `topic <> 'account' or business_name is not null`, is unchanged: a business name stays optional for 'signup'.
-- Self-check below: rolls the whole file back on any surprise.

set lock_timeout = '3s';

begin;

create temp table contact_1b_before on commit drop as
select (select count(*) from public.contact_messages) as messages,
       (select coalesce(jsonb_object_agg(topic, n), '{}'::jsonb) from (select topic, count(*) n from public.contact_messages group by topic) t) as by_topic;

alter table public.contact_messages drop constraint if exists contact_messages_topic_check;
alter table public.contact_messages add constraint contact_messages_topic_check
  check (topic in ('signup', 'question', 'account', 'comparison', 'other'));

do $$
declare b record;
begin
  select * into b from contact_1b_before;
  -- (a) the check, as written: exactly one topic check on the table, and it names all five values
  if (select count(*) from pg_constraint where conrelid = 'public.contact_messages'::regclass and conname = 'contact_messages_topic_check'
        and pg_get_constraintdef(oid) like '%signup%' and pg_get_constraintdef(oid) like '%question%' and pg_get_constraintdef(oid) like '%account%'
        and pg_get_constraintdef(oid) like '%comparison%' and pg_get_constraintdef(oid) like '%other%') <> 1 then
    raise exception 'contact-1b self-check (a): contact_messages_topic_check is not as expected';
  end if;
  -- (b) no row changed
  if (select count(*) from public.contact_messages) <> b.messages
     or (select coalesce(jsonb_object_agg(topic, n), '{}'::jsonb) from (select topic, count(*) n from public.contact_messages group by topic) t) <> b.by_topic then
    raise exception 'contact-1b self-check (b): contact_messages rows changed';
  end if;
  -- (c) the account rule is still there
  if not exists (select 1 from pg_constraint where conrelid = 'public.contact_messages'::regclass and contype = 'c'
        and pg_get_constraintdef(oid) like '%account%business_name%') then
    raise exception 'contact-1b self-check (c): the account / business-name check is missing';
  end if;
end $$;

commit;

-- ── VERIFY (read only) ──────────────────────────────────────────────────────────────────────────────────────
-- select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.contact_messages'::regclass and contype = 'c' order by 1;
-- select topic, count(*) from public.contact_messages group by 1 order by 1;
