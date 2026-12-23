# admin-access-refresh — report

23 December 2026 · branch `batch-2` · commits 4d6f78fd (code, harness), ba3035c5 (reference manual V17.16) and this report's commit.
Not pushed and not deployed. No migration.

## 1. The brief

- Nothing in the brief was garbled, and no instructions contradicted each other.
- **One premise was untrue:** the brief said "Requests stay no-store with the native auth header, as now." Only Admin › Demos used
  `cache: 'no-store'`, and Partners' two list reads sent no `Authorization` header at all. I made every admin list read
  no-store with `nativeAuthHeader()`, which is what the brief asked for, rather than leaving them as they were. Partners' POST and
  mail requests still send no header (not list reads; left alone, Open item 144).
- **Admin-only:** visitors and operators see what they saw before. For non-admins the demo dashboard keeps `sm:hidden` and shows
  nothing in the walkthrough; the order page's markup is byte-identical; the KDS and walkthrough render nothing extra.

## 2. Problem 1 — Admin link on demo screens

**How it works**
- `components/admin/DemoAdminMenu.tsx` wraps the existing `UserMenu` with `isAdmin`, `showIdentity={false}`,
  `showSignOut={false}` and `deviceItems={false}`, so the menu shows Admin, Privacy and Terms. No new design.
- It renders nothing unless `/api/auth/me` (no-store, native auth header) returns `is_admin === true`. It also renders nothing
  inside an iframe, so the laptop walkthrough doesn't show it twice: the outer bar has it, the framed pages don't.
  `isAdmin` comes only from that server check.
- The two hooks (`useServerAdmin`, `useInFrame`) live in `components/admin/admin-presence.ts`.
  - The order page and the KDS load the menu with `next/dynamic` (ssr off), so customer bundles carry no menu code and the i18n
    namespace check (`messages-split`) is unchanged against HEAD.
  - My first version imported the menu statically. That added six namespaces to the order page's bundle and `userMenu` to the
    KDS; `messages-split` caught it, and the dynamic import fixed it.
- `UserMenu` gained two props, with defaults that leave every existing caller unchanged:
  - `deviceItems`: default true; gates the van chooser and "This device".
  - `align`: default `'right'`. At 390 px the KDS menu sits at the left, and a right-aligned dropdown ran off the screen there,
    so the KDS uses `align="left"`.

**Screen by screen**

| Screen | Admin | Visitor / operator |
|---|---|---|
| Demo dashboard | Existing menu at every width, `isAdmin={isAdmin}` (was `!isDemo&&isAdmin`); shown in the walkthrough when not framed | Unchanged: menu at phone width, hidden from `sm`; none in the walkthrough |
| Demo KDS | Menu after "← Dashboard", only when `isDemo && isAdmin` (the KDS's existing demo-only `/api/auth/me` check) | Nothing added |
| Demo order page | Menu beside the back link | Byte-identical markup |
| Walkthrough (`/try/<slug>`) | Menu in the wide top bar and in the phone banner | Nothing added |

**Real (non-demo) operator screens (item 3)** were checked in the code only, because the brief allows no live trading truck:
- Manage: `UserMenu` with the server's `isAdmin` at all widths. Admin is reachable at phone width.
- Dashboard: `UserMenu` at all widths, `isAdmin` unchanged. Admin is reachable at phone width.
- Kitchen screen: there is no account menu. The "← Dashboard" link is always shown, so Admin is one tap further away
  (← Dashboard → menu → Admin). I didn't add a menu there, because the brief asked for a check on real screens, not a change.
  This is noted in Open item 144.

## 3. Problem 2 — admin lists refresh

**The host.** `components/admin/admin-refresh.tsx` provides `useAdminRefreshHost(activeTab)`. It keeps one loader per tab and lets
only one reload run per tab at a time. The current tab reloads:
- when the page becomes visible again (`visibilitychange`). This also restarts the 60 s timer, which stops while the page is hidden;
- on `pageshow` with `persisted` (back/forward cache);
- on native app resume (`onAppResume`, Capacitor `appStateChange`);
- on a tab switch, except when the tab mounted less than 1.5 s ago, because it has just loaded itself;
- every 60 s while the page is visible;
- on the header **Refresh** button. It is admin-only, because it sits on the Admin page, and shows an icon plus "Refresh". While
  loading it spins, reads "Refreshing…" and sets `aria-busy`, for at least 400 ms.

**Silent loaders.** A registered loader:
- shows no loading flag and no error banner or alert;
- keeps the current list when the request fails;
- never touches filters, scroll position, the open item or a draft.

**Tab by tab**

| Tab | What a refresh reloads | What it keeps |
|---|---|---|
| Trucks / Features / Domains | The page's `load({silent:true})` | Filters, edit state |
| Demos | The list | Filters. The "To" date moves to today only if you never touched it |
| Inbox | The conversation list | The open thread and the reply draft. `?c=` opens a thread on the first load only. The open thread's own messages are not reloaded (Open item 144) |
| Outreach | The list | Filters, selection |
| Partners | The list and the overview (now with the native header) | Selection, forms |
| Events | The list for the current scope | Scope, selection |
| Screenshots | The log | — |
| Pricing check | The data | — |
| Countries | The rows and counts | A form you changed stays as you left it; untouched forms take the new row |
| FAQ | Sections, items, translations | Items you are editing |
| Templates | Prospects always; the rows only while no template is open (the editor is seeded from the row) | Typed snippet drafts that differ from the stored text |

**Dev-only note.** React StrictMode runs mount effects twice in dev, so a freshly opened tab makes two requests on localhost. One
mount in production makes one request.

## 4. Checks (one at a time, demo trucks only)

**Live harness: `scripts/_admin-access-refresh-live.cjs`** against my dev server at hatchgrab.localhost:3000.
- One headless Chromium per check, closed after each.
- `/api/auth/me` was stubbed as admin or as logged-out, because I can't sign in as admin headlessly.
- Final run (run 4, after the dynamic-import change): **69 passed, 0 failed.** Run 3 before it was also 69/69.

1. **Menus.** Demo dashboard, demo KDS, demo order page and walkthrough, at 390 and 1280:
   - Admin: the menu button is visible; there is exactly one admin menu in the top document and none in frames; Admin is in the
     menu; the open menu is wholly on screen; and Admin opens `/admin`.
   - Visitor: no admin menu and no Admin entry; the dashboard menu shows at 390 and hides at 1280, as today; no menu button on the
     other screens.
2. **Demos appear without a reload.** Admin › Demos stayed open while a demo was built from another browser context:
   - On the 60 s timer it appeared after **53 s** (run 4), with no reload and no click. Runs 2 and 3 took 52 s and 53 s.
   - Refresh, a visibility change and a tab switch each made one reload, measured against the request count at mount.
3. **Typing survives.** On Admin › Inbox, a typed reply draft survived Refresh, a visibility change, a tab switch, and a 63 s wait
   for the timer while a new conversation appeared in the list.

Screenshots are in `docs/admin-access-refresh/` (git-ignored). I looked at them: the dashboard 1280 dropdown (Admin, Privacy,
Terms), the walkthrough top-bar menu, the KDS 390 menu opening to the right, and Admin › Demos showing "Demo Kitchen (…)" and
the Refresh button.

**Static checks**
- `npx tsc --noEmit -p .`: clean, re-run after the last change.
- ESLint per changed file against HEAD: no new findings, and the new files are clean.
  - `scripts/demo-2.cjs` reports "Parsing error: Identifier expected" at 826:38. HEAD's copy has the same error at 823:38, so it
    was already there; my re-pin only moved it 3 lines down. `node --check` parses the file fine.

**Existing tests (item 4).** I ran the 95 listed harnesses that touch UserMenu, the dashboard, demos and admin, one file at a time,
on the working tree and on a clean HEAD worktree:
- **51 fail on both, and they are the same 51.** A line-by-line diff of the failures showed new lines in only two files, and both
  are fixed:
  - `messages-split`: the static import, fixed by the dynamic import. It is now 243 passed / 5 failed, the same lines as HEAD.
  - `demo-2`: the walkthrough-menu pin, re-pinned. It is now 184 passed / 6 failed, the same lines as HEAD.
- So none of the 51 failures is new. They are: add-order-render, allergen-card-country, anz-1, app-fixes-2, audit-fixes,
  batch-reservation-edit-lock, billing-1, billing-2, canada-1, competitor-features-2, copy-truth-1, costs-accounts-1,
  countries-api, country-settings-parity, currency-registry, cwv-2, demo-2, dot-overlap-labels, europe-settings, event-pricing,
  event-types, faq-1, faq-2, france-1, france-notes-1, france-vat-1, inbox-1, language-phase-1a, languages-1, legal-follow-ups,
  legal-languages-1, longer-intervals-1, messages-split, money-sweep-parity, native-prices, phone-parity, plan-features-config,
  plans-data-model, pricing-pages, screenshot-truck-details, seo-geo-2, signup-country, site-chrome-1,
  slot-interval-grid-routing, tidy-1, tidy-2, till-pack-2, time-dates-parity, us-polish-batch, us-rehearsal-fixes,
  world-countries-1.
- **Not run:** 6 related files that are not in the harness lists: dashboard-auth-2, legal-languages-1-payments,
  menu-import-pages-1, outreach-templates-render, plan-features-1, screenshot-truck-details-render.
- One harness rewrote `docs/delivery-1/card-dashboard.html` during the sweep. I restored it from git. The HEAD worktree is
  removed.

## 5. Test demos and SQL

The harness built 4 sample-menu demos in total (template pizza, GB; no AI, no email) and deleted each one:
- demo-xe1me58b6mkeark439azfvgfrp
- demo-38b76j1ndq27jq4k1bmj4787jg
- demo-e1n95rspkrkma10wmm6ctc7pm5
- demo-sk68h8m32ry2w1w8p9cy66ns7h

No live trading truck was touched. The delete is guarded: the id must come from the run, start with `demo-`, be unclaimed, come
from the landing page and be created today. It removes the menu files and runs `deleteTruckCascade` (supabase-js), then:

```sql
select t.id, t.slug, t.dashboard_token, t.name, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = $1 and t.id like 'demo-%'
```

```sql
select s.truck_id, s.created_at, s.expires_at, t.name, t.country from public.demo_sessions s join public.trucks t on t.id = s.truck_id where s.truck_id = $1
```

```sql
delete from public.demo_events where demo_id = $1 and demo_id like 'demo-%'
```

```sql
select (select count(*) from public.trucks where id = $1)::int as trucks, (select count(*) from public.demo_sessions where truck_id = $1)::int as sessions, (select count(*) from public.country_signals where truck_id = $1)::int as signals, (select count(*) from public.demo_events where demo_id = $1)::int as events
```

The verify query returned 0 / 0 / 0 / 0 for every demo.

## 6. Files

- **New:** `components/admin/DemoAdminMenu.tsx`, `components/admin/admin-presence.ts`, `components/admin/admin-refresh.tsx`,
  `scripts/_admin-access-refresh-live.cjs` (run by hand; excluded in `scripts/harnesses.json`).
- **Changed:**
  - `components/dashboard/UserMenu.tsx`, `components/demo/DemoWalkthrough.tsx`;
  - the demo dashboard, KDS and order page (`app/(app)/dashboard/[token]/page.tsx`, `…/kds/page.tsx`,
    `app/(app)/trucks/[slug]/order/page.tsx`);
  - `app/(app)/admin/page.tsx`;
  - the admin tabs: Countries, Demos, DiscoveryEvents, Faq, Inbox, Outreach, Partners, PricingCheck, Screenshots, Templates;
  - `scripts/demo-2.cjs` (re-pinned) and `scripts/harnesses.json`.
- **Manual:** V17.16 — a new "Admin access and refresh" section, Open items 143–144, and a changelog entry.

## 7. Open points

- **143:** after the deploy, on the iPhone app as an admin, open a demo from Admin › Demos and use the menu → Admin. Then check
  that app resume refreshes Admin › Demos. On localhost `/api/auth/me` was stubbed and the native path was not exercised.
- **144:** left as they were:
  - Partners' POST and mail requests send no Bearer;
  - the Inbox's open thread doesn't auto-refresh;
  - Templates skip their rows while a template is open;
  - the real kitchen screen has no account menu.

## 8. Housekeeping

- I started the dev server for this workstream and stopped it at the end.
- No headless browsers or harnesses are left running.
- The unrelated untracked files `docs/demo-origin-report.md` and `docs/gemini-claims-check-report.md` were not committed.

## Undo (only if Dominic asks)

```
git revert <report commit> ba3035c5 4d6f78fd
```

No database change to undo. The test demos are already deleted.
