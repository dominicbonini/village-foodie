# demo-kitchen-1 — STOPPED at Step 1 (7 December 2026)

Written for Dominic. **Stopped as the brief instructs:** a demo truck's dashboard token reaches more than that truck's
kitchen, orders and menu. It reaches the visitor's email, the sign-up claim, and owner powers in Manage (including
creating logins and sending emails to any address).

**Nothing was changed:**
- no code, migration or commit;
- nothing deployed;
- no email sent.

Steps 2 and 3 (the button wording and the follow-up email) were **not started**. They do not depend on the kitchen
decision, but the brief puts Step 1 "before building", so I did not build them without your word.

- **Garbled spans:** none found.
- **Contradictions:** none found in the brief.
- **Read-only SQL:** one query (§4).
- **Not touched:** no `.env*` file opened, no live trading truck.
- **Branch:** `batch-2`.

---

## 1 · What a demo truck's dashboard token can reach

**Why the token goes so far:**
- **Demo carve-out:** `lib/truck-access.ts:56-59`, `resolveTruckAccessWith`: `if (isDemoIdentifier(truck.id)) return { ok: true, role: 'owner', … via: 'demo' }`.
  Any request carrying a demo truck's token is treated as **the owner, with no sign-in**.
- **Token-only routes:** several routes never call that function at all and accept any truck's token on its own.

| Reach | Route | Brief's test | Detail |
|---|---|---|---|
| That demo's kitchen, orders, events | `/api/dashboard`, `/api/dashboard/action`, `/api/events/manage`, `/api/events/action`, `/api/events/affected-orders`, `/api/printing` | ✅ allowed | What the KDS needs. |
| **The visitor's email** | `/api/dashboard` (GET) returns `demo.email` = `demo_sessions.email` (`app/api/dashboard/route.ts:895-905`) | 🔴 **STOP** | The Save-my-menu address. It is in **the same payload the KDS loads**, so anyone who opened the kitchen could read it in the browser's tools. (`visitor_email`, the address given before the build, is not returned.) |
| Writing the visitor's email | `/api/demo/save-email` (token **or slug**) | 🔴 | It overwrites `demo_sessions.email`, extends the demo to 14 days, and **emails a link containing the dashboard token** (`/api/demo/return?t=<token>`) to whatever address was typed (`save-email/route.ts:60-104`). |
| **The sign-up claim** | `/api/signup` with `{ demo: <token> }` (`signup/route.ts:206-221`) | 🔴 **STOP** | A token claim **overwrites an existing claim** (`claimed_by_operator_id`); only a slug claim is limited to unclaimed demos. Someone else's claimed demo, and with it its menu carry-over, can be moved to a new account. |
| **Manage, as owner** | `/api/manage` (about 100 actions) | 🔴 beyond kitchen/menu | Settings, business details, schedule, events, vans, private link, WhatsApp disconnect, exclusion terms, bundles, costs, reports. **Only the 7 custom-domain actions are blocked for demos** (`manage/route.ts:613-618`). |
| **Creating logins and sending email** | `/api/manage` `invite_team_member` (`manage/route.ts:2895-3070`) | 🔴 beyond kitchen/menu | No demo guard and no plan gate: it creates a Supabase login for **any email address** and sends a HatchGrab invitation email through Brevo. **Never used on a demo so far** (K1: 0 rows). |
| AI spend | `/api/manage/process-menu`, `process-schedule`, `process-allergens`, `commit-menu` (token only) | ⚠️ | Menu and schedule reading on our Gemini account. |
| Other routes | `paperwork`, `weekly-post`, `till/archive`, `native/bind-device`, `whatsapp-preview` | ⚠️ | Token or owner. `whatsapp-signup` refuses as not available. |
| Another truck | none found | ✅ | Every lookup is `eq('dashboard_token', token)` → that one truck. A demo has no operator, so `native/my-trucks` / `switch-truck` list nothing. |
| Admin | none found | ✅ | Admin routes use `verifyAdmin` (session plus `operators.is_admin`). The demo carve-out returns `via: 'demo'`, never `'admin'`. |

**Two more facts that matter for the decision:**

1. **The public slug already leads to the token today.** `/api/demo/save-email` accepts the **slug** (which is in the order
   page's address) and emails the token link to any address the caller chooses. So demo-review-1's premise, "the slug is
   not a credential", is not true in practice: anyone with a demo's order-page link can get its token in one step. This is
   pre-existing and not caused by this workstream. It should be closed whichever option you pick.
2. **The real KDS puts the token in request URLs.** For example `staffFetch('/api/dashboard?${params}')` with
   `new URLSearchParams({ token })` (`kds/page.tsx:619`), `/api/events/manage?token=…` and
   `/api/events/affected-orders?…&token=…`. Mounted as it is, the token would be out of the page address but **in every
   API request URL** (Vercel's request logs). "Keep the token out of every URL" only holds for page addresses and links.

## 2 · Options

| Option | What | Your decisions kept | Effort | Risk to real trucks |
|---|---|---|---|---|
| **1 · Kitchen-only demo key (recommended)** | The real KDS gets one new input: a "data source". Real trucks keep today's token source **byte for byte**. The demo source talks to a new slug-keyed `/api/demo/kitchen`. It returns the same shape as `/api/dashboard` but **only this tab's order keys**, with **no `demo.email`**. It accepts only kitchen actions (confirm → cooking → ready → collected) on those keys. **No dashboard token in the browser at all.** Demo-only hiding: finish/cancel event, settings, PIN/app lock, the old intro popup. | All of them, and the token never reaches the browser | High: about 3–4 days. A 3,400-line screen with 12 fetch sites to route through one switch, plus harnesses | Low if the switch defaults to today's path; proved with the KDS harnesses (language-phase-1b renders the KDS, plus the KDS suite) |
| 2 · Real KDS with the token, after narrowing what a demo token can do | Server-resolve slug → token and mount `<KdsPage token>` (as `/kds/<kds_token>` already does). **First** close everything in §1 that exceeds kitchen/orders/menu for `demo-` trucks: drop `demo.email` from `/api/dashboard`; token claims follow the slug rule (unclaimed only); a demo allowlist in Manage (block team invites, AI menu processing, WhatsApp, weekly post, paperwork); stop `save-email` emailing a token link when called by slug. | Real KDS ✅; "token out of every URL" ❌: it stays in API request URLs | Medium: about 2 days. Guarded edits in about 8 shared routes, all behind `isDemoIdentifier` | Medium: the edits sit in routes real trucks use, each behind the `demo-` check |
| 3 · Keep the demo card, make it look like the KDS | demo-review-1's option A: the real `OrderCard` in a KDS-styled frame, fed by the walkthrough API | ❌ not "the real kitchen screen" | Medium: 1–2 days | None |

**Close these whichever option you pick** (they are live today):
- (a) `save-email` by slug emails the token to any address;
- (b) `invite_team_member` on demo trucks;
- (c) token claims overwriting a claimed demo;
- (d) `demo.email` in `/api/dashboard`.

Option 2 includes all four. Option 1 needs (a)–(c) done separately (about half a day), since the token would still exist
behind the dashboard.

## 3 · Steps 2 and 3: not started

Neither needs the kitchen decision:
- **Step 2:** the order page's demo banner button for uploaded menus becomes "Start free, keep my menu →" in every live
  language.
- **Step 3:** the follow-up email:
  - about 1 hour after the build, from the existing hourly sweep, held between 21:00 and 08:00 local until 08:30;
  - `followup_sent_at` plus a migration;
  - from "Dominic from HatchGrab", reply-to hello@;
  - the funnel count and the privacy line.

I can build them on their own now if you say so.

## 4 · Every query run

```sql
-- K1 · has anyone ever added a team member to a demo truck? → 0 rows, 0 trucks
select count(*) as team_rows_on_demo_trucks, count(distinct truck_id) as demo_trucks_with_team
from public.truck_users
where truck_id like 'demo-%';
```

## 5 · Decisions needed

1. **The kitchen:** option 1 (kitchen-only key; no token in the browser), 2 (the real KDS with the token, after narrowing
   it), or 3 (keep the card, styled)?
2. **Close the four live gaps (a)–(d)** in this workstream?
3. **Steps 2 and 3:** build them now, independently of question 1?
