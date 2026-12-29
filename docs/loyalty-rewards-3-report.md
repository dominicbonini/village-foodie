# loyalty-rewards-3: the loyalty reward line on tickets, the kitchen card, the confirmation page and the email

29 December 2026 · branch `batch-2`, commit **64a05e38**. Local `main` is fast-forwarded to it. **Not pushed, not deployed.**
No SQL was run and there is no migration: this round changes code only.

## 1. What was asked (loyalty-rewards-2 report §6 Q1, approved)

When an order uses a **money-off** loyalty reward (a normal money-off reward, or the money-off fallback for a free item the menu doesn't have), show one line saying why the total is lower: **"Loyalty reward −£3.00"**. It goes on the kitchen card, the printed ticket, the customer's confirmation page and the receipt email. Free-item rewards stay as they are.

## 2. What was built, surface by surface

The rule is the same everywhere. An order gets the line when its `discount_code` starts with `LOYALTY:` and its `discount_amt` is above 0.

- That covers an online reward (`LOYALTY:<id>:<ref>`), a walk-up (`LOYALTY:<id>:dash-<key>`) and an offline replay (`LOYALTY:offline:<ref>`).
- A promo code never gets the line.
- A free item never gets the line either: it stores no code, so it keeps its own line, "1x Pepperoni (LOYALTY)" and the LOYALTY badge. A capped free item still shows what's left to pay.
- The rule lives in one helper, `lib/loyalty/reward-line.ts` (`loyaltyMoneyOff`). It is safe to load in the browser, and `lib/loyalty/checkout.ts` now takes its `LOYALTY:` prefix from there, so there is one copy.

| Surface | Before this round | Now |
|---|---|---|
| **Kitchen card** (Orders tab) | No discount line. Only the lower total in the card header. | "Loyalty reward −£3.00" under the dishes, in the same small grey style as the card's existing charge lines (delivery or service charge). Hidden wherever the card already hides amounts (the KDS's Cook view). |
| **Kitchen screen (KDS)** | The same as the card. | The same line. See §3. |
| **Printed ticket** (Bluetooth and wired: one builder, `buildCombined`) | No discount line. | `Loyalty reward               -£3.00` on the line **just above TOTAL**, padded to the full paper width. |
| **Order confirmation page** (after placing, and when reopened from the order link) | **No discount row.** Only the lower Total. | "Loyalty reward −£3.00" above Total, in the page's green discount colour. |
| **Customer emails** (confirmation, the ready email, and the time-change and edit emails) | **No discount row.** The template's old discount row "was emptied long ago". | A "Loyalty reward −£3.00" row above Total, styled like the other charge rows. The plain-text part gets `Loyalty reward: −£3.00` above `Total:`. |

**Your question about existing wording.** Neither the confirmation page nor the email showed the discount in any form before. So nothing existing was kept or replaced, and the new line is the only wording on both. The one place a customer already saw the discount is the checkout, before placing the order. It shows "£3 off (loyalty reward) −£3.00" (`order.loyalty.rewardLine`). That is unchanged.

**How the line reaches each surface:**
- **Confirmation page.** `/api/orders/[id]` now also reads `discount_code` and `discount_amt`. It sends back only `loyaltyRewardOff: 3`, never the code itself. Right after placing, the page uses the amount it already holds.
- **Emails.** All 7 places that send a customer email now pass the order's `discountCode`:
  - in `app/api/dashboard/action/route.ts`, the confirm, ready, edit, walk-up and time-change emails (the time-change query now also reads `discount_code`);
  - `app/api/orders/submit/route.ts`;
  - `lib/payments/promote-draft.ts`.

## 3. A decision I made: the KDS shows the line too

The approved wording said "kitchen order card". The KDS uses the same card component and **shows the order total**, so I let it show the reason as well: a lower total with no explanation is what the line exists to fix. The KDS's **Cook** view, which by design shows no amounts at all (`hideAmounts`), shows no reward line either. If you'd rather keep the KDS free of money lines beyond the total, it is one condition in `OrderCard.tsx`.

## 4. Paper: 58 mm and 80 mm

- **Width.** 80 mm has 48 columns and 58 mm has 32. "Loyalty reward" plus the amount fits on one line on both, with the amount right-aligned to the edge.
- **Long words wrap.** On 58 mm, a long translation wraps onto two lines, with the amount on the last one and nothing past the paper's edge. For example, Polish "Nagroda z karty lojalnościowej", Romanian "Recompensă de pe cardul de fidelitate" and Portuguese "Recompensa do cartão de fidelização" are longer than 32 columns minus the amount. The harness checks the Polish case.
- **The minus sign.** Paper prints a plain ASCII **"-"**, not the typographic "−". The printer path folds text to ASCII, so "−" would print as "?". Screens and emails keep "−".
- **Currency format.** The amount uses the truck's own money format, e.g. `-JPY 300` for a yen truck (checked).
- **Everything else is unchanged.** Every other ticket line is exactly as before. A promo-code order prints byte-for-byte the same as an order with no discount.
- **Previewing it.** `/dev/ticket-preview` has a new **"Loyalty reward — £3.00 off"** scenario. Its field-by-field check gained a `reward` row, and it reports "all match" at both widths.

## 5. Translations

There are 4 new keys, all "Loyalty reward" in English: `ticket.loyaltyReward`, `orderCard.loyaltyReward`, `emailCustomer.loyaltyReward` and `order.loyalty.reward`. They are in en-GB and the 54 other used bases, 55 files in all. fil-PH, hi-IN, ta-LK, ur-PK and vi-VN were skipped as briefed.

- **Where the words come from.** Each language uses the word its own checkout already uses: the bracketed part of `order.loyalty.rewardLine`, capitalised (Georgian has no capitals). The customer therefore sees the same term at checkout and on the receipt.
- **Regional overrides.** None were needed. No regional file overrides the reward wording, so en-US, fr-CA, es-MX and the others inherit their base.
- **Per-namespace files.** `messages/ns/*` were regenerated with `split-messages`, and `--check` passes (136 namespaces).
- **The words:** am የታማኝነት ሽልማት · ar مكافأة ولاء · az Loyallıq mükafatı · bg Награда за лоялност · bn লয়্যালটি রিওয়ার্ড · bs Nagrada za vjernost · ca Premi de fidelitat · cs Věrnostní odměna · da Loyalitetsbelønning · de Treueprämie · el Δώρο πιστότητας · en Loyalty reward · es Premio de fidelidad · et Püsikliendipreemia · fi Kanta-asiakaspalkinto · fr Récompense fidélité · he הטבת מועדון · hr Nagrada za vjernost · hu Hűségjutalom · hy Հավատարմության պարգև · id Hadiah loyalitas · is Vildarverðlaun · it Premio fedeltà · ja ロイヤルティ特典 · ka ლოიალობის ჯილდო · kk Жинақтау картасының сыйлығы · km រង្វាន់ភាពស្មោះត្រង់ · ko 단골 리워드 · lo ລາງວັນລູກຄ້າປະຈຳ · lt Lojalumo dovana · lv Lojalitātes balva · mk Награда за лојалност · mn Лоялти бэлэг · ms Ganjaran kesetiaan · nb Lojalitetsbelønning · ne लोयल्टी पुरस्कार · nl Spaarbeloning · pl Nagroda z karty lojalnościowej · pt-BR Recompensa do cartão fidelidade · pt-PT Recompensa do cartão de fidelização · ro Recompensă de pe cardul de fidelitate · ru-KZ Награда по карте лояльности · si ලෝයල්ටි ත්‍යාගය · sk Odmena z vernostnej karty · sl Nagrada s kartice zvestobe · sq Shpërblim nga karta e besnikërisë · sr Nagrada za lojalnost · sv Lojalitetsbelöning · sw Zawadi ya uaminifu · th รางวัลสะสมแต้ม · tr Sadakat ödülü · uk Нагорода за лояльність · uz Sodiqlik mukofoti · zh-HK 會員獎賞 · zh-TW 集點獎勵.

On paper, a non-Latin word goes through the same ASCII step as every other translated ticket word, such as TOTAL. That is existing behaviour, not new in this round.

## 6. Checks

I ran each check on this work and on the commit before it (e44a3ffd, in a separate worktree) and compared the failure lines. **No check fails that didn't fail before.**

| Check | Before (e44a3ffd) | Now (64a05e38) |
|---|---|---|
| Typecheck (`tsc --noEmit`) | clean | clean |
| eslint on the changed files | 20 entries | the same 20 (per file, per rule) |
| **loyalty-rewards-3** (new) | — | **40 / 0** |
| **loyalty-rewards-3-screens** (new, browser) | — | **21 / 0** |
| loyalty-2 · loyalty-2-wallet · loyalty-3 | 117/0 · 87/0 · 86/0 | 117/0 · 87/0 · 86/0 |
| loyalty-rewards-1 · loyalty-rewards-2 · stamps-colour-1 | 61/0 · 54/0 · 49/0 | 61/0 · 54/0 · 49/0 |
| emails-i18n-1 · email-sender-1 | 512/0 · 46/46 | 512/0 · 46/46 |
| allergen-kitchen-1 (kitchen) | 30/30 | 30/30 |
| printing-copy, -dedupe, -failure-split, -gating, -network-guard | pass | pass |
| messages-keys-used | 56 / 5 (the 5 unused bases) | 56 / 5 |
| messages-parity | 68 failures | the same 68 lines |
| split-messages `--check` | ✓ | ✓ |
| printing-escpos-identity | 2 failed (D38 control lines) | the same 2 |
| printing-transport-contract | 2 failed (netRefused) | the same 2 |
| audit-fixes | TypeError; "ukPlain/euro ticket BYTE-IDENTICAL to BEFORE" ✗ | the same |
| loyalty-1 | 80 / 1 | 80 / 1 |
| france-receipts-1 | 34 / 19 | 34 / 19 |
| delivery-1 | 103 / 104 ("Pickup unchanged") | the same |

- **loyalty-1's one failure is old, but its list grew.** The failing check is "lib/loyalty is imported only by…". It already failed before this round. Its list of extra importers now also names `components/dashboard/OrderCard.tsx`, `lib/email.ts` and `lib/printing/mapOrderToTicket.ts`. Those three import only the new code-free helper `lib/loyalty/reward-line.ts`. The check's allowed list is out of date, not the code.
- **Harness housekeeping.** The delivery-1 harness rewrites `docs/delivery-1/card-dashboard.html` when it runs. I put it back before committing.
- **Bundling note for future harnesses.** loyalty-rewards-3 bundles with esbuild directly, in production mode. The shared `_render-kit` bundle runs in development mode and overlays pinned messages. In that mode, use-intl can't format a message with a placeholder, so the email failed with INVALID_MESSAGE. emails-i18n-1 does the same as this harness, for the same reason.
- **Sweep registration.** `run-harnesses --dry-run` refuses only the 2 files it already refused (demo-emails-dedupe-2, app-token-gap). The screens harness is listed under `needs_a_browser`.

## 7. Screenshots

GB, en-GB, a made-up copy of the test kitchen. Every `/api` call was answered by the harness, so nothing was written. Saved in `~/Downloads/hatchgrab-review-26dec/loyalty-rewards/`, with a new "loyalty-rewards-3" section at the end of its `index.html`.

- `lr3-1-kitchen-cards-1280.png` and `-390.png`: Dana, £3 off online (total £11.00). Eli, a walk-up with the £6.50 fallback (total £9.50). Fay, a free Pepperoni with the LOYALTY badge and no reward line.
- `lr3-2-kds-1280.png`: the same three orders on the kitchen screen.
- `lr3-3-ticket-58mm.png` and `lr3-3-ticket-80mm.png`: `/dev/ticket-preview`, "Loyalty reward -£3.00" just above TOTAL £39.50.
- `lr3-4-confirmation-1280.png` and `-390.png`: "Loyalty reward −£3.00", then Total £11.00.
- `lr3-5-email.png`: the real confirmation email at 640 px, with the row above Total £11.00.

## 8. Open points

1. **The KDS shows the line** (§3). Say if you want it on the Orders cards only.
2. loyalty-1's out-of-date allowed list (§6). It needs a one-line update the next time that harness is touched. I left it alone because it was failing before this round.

## Undo (only if Dominic asks)

This round is code only: no migration and no data changes. To undo it, run `git revert 64a05e38` on batch-2 and move main to match.
