# i18n-dev-reload — new translation keys without a dev-server restart

10 December 2026 · branch `batch-2` · nothing committed, nothing deployed, no database access, the dev server not started, stopped or restarted by me.

**Status:** the fix is in, and every offline check passes (part (a) of `scripts/i18n-dev-reload-check.cjs`: production unchanged, byte for byte). **One dev-server restart is needed now.** After it, I run part (b), the live no-restart test, and re-run `scripts/landing-page-12-screens.cjs` (§6).

---

## 1. Why new keys only appeared after a restart

There were two loaders and three caches. All are module-level state in the running server, and none of them looks at the disk again.

| File | What kept the old words |
|---|---|
| **`lib/i18n/registry.ts`** (what `translatorFor`, `messagesOf`, `languageWords` / page seeds read — the whole new landing, emails, tickets) | **(1)** `wordsOf()` runs a language's `serverWords(() => require(…))` loader once and **stores the words over the loader** (`byNs.set(namespace, tree)`). **(2)** On a hot reload Turbopack re-runs the generated catalog module (`lib/i18n/catalog/<ns>.ts`), which calls `registerLanguage(ns, locale, serverWords(newLoader))`. But `registerLanguage` **refuses to replace words already there** (`if (!isBranch(byNs.get(namespace)))`), so the new loader is dropped. **(3)** `MERGED` keeps every merged namespace. |
| **`lib/i18n/messages.ts`** (`messagesFor`: next-intl's `getRequestConfig` in `lib/i18n/request.ts`, `getTranslations`) | `en-GB.json` is a **static import**. Every other file is a loader in `lib/i18n/locale-files.ts` that `fileOf()` runs once and **stores over itself**. `CACHE` keeps every merge. |

**Why English sometimes did update but other languages never did.** A re-run catalog module calls `registerNamespace`, and that *does* replace the English base and clear `MERGED`. So an English key showed once Turbopack re-ran the catalog module. A German, French or Arabic key stayed on its first copy until the process restarted.

**Why the restart also ran `split-messages`.** `npm run dev`'s `predev` runs `scripts/split-messages.cjs`. Before this change, the registry also needed the generated `messages/ns/<locale>/<ns>.json` files to be rewritten before anything could change.

Check **a5** reproduces this on HEAD's own `registry.ts`, run in development: a simulated hot reload re-runs the catalog module and re-registers both. The English key shows; German keeps `"Hallo"` (its first copy), and its new key appears only as the English fallback.

## 2. The fix (development only)

When `process.env.NODE_ENV !== 'production'`, on the server, both loaders read the **authored** files `messages/<locale>.json` from disk on each request:

- **`lib/i18n/dev-files.ts`** is new and is the only file that touches the disk.
  - `devMessageFile()` reads a file under `messages/`. It parses again only when the file's modification time or size changes; otherwise it returns **the same object**, so nothing is re-parsed or re-merged while a file is unchanged.
  - `devNamespaceFile(locale, ns)` returns one namespace of an authored file. That is exactly what `split-messages` writes to `messages/ns/<locale>/<ns>.json`, because the script only slices each file by namespace. So **no split is needed either**.
  - A file caught mid-write (invalid JSON for a moment) keeps its last good words.
  - **It compiles every message exactly as the bundle's copy is compiled.** `next.config.ts` sets next-intl's `experimental.messages.precompile: true`: every JSON file under `messages/` is imported already compiled by icu-minify, and the formatter is the format-only one. A raw `"Needs approval ({count})"` would show its `{count}` unformatted. So the reader runs the same `icu-minify/compile` on each message, loaded at run time from `node_modules` so no bundle sees it. It also leaves out objects holding no message (en-GB's empty `planNames`), as next-intl does. And it passes the result through JSON once, as next-intl does, because icu-minify's plural objects have no prototype and React refuses to pass those to client components (§8). Check a6 proves the output equals next-intl's own loader output, leaf for leaf and prototype for prototype. If precompile is ever switched off in `next.config.ts`, a6 fails until the reader is changed to match.
  - If `node:fs`, `node:path` or the compiler can't be loaded, the reader switches itself off, and the server loads as it did before.
  - It imports nothing. `node:fs` / `node:path` come from `process.getBuiltinModule` at run time, so no bundle resolves a Node module, and a browser bundle that carries the registry carries no fs.
- **`lib/i18n/registry.ts`**:
  - `namespaceMessages()` hands over to `devNamespaceMessages()`. That builds the en-GB namespace, then each locale of the chain (English override or language), merged the same way production merges, with the merge kept while every part is the same object.
  - `wordsOf()` returns the file's words without storing them, so page seeds (`languageWords`) are fresh too.
- **`lib/i18n/messages.ts`**: `messagesFor()` hands over to `devMessagesFor()`, the same files merged the same way, from disk.

**How production is kept identical.**
- Every dev addition sits between `/* i18n-dev-reload:dev-start */ … /* i18n-dev-reload:dev-end */` markers.
- Every one is either a declaration (an import, a cache, a function) or opens with the literal test `process.env.NODE_ENV !== 'production'`. Next inlines `NODE_ENV` at build, so the test becomes `false` and the branch is dropped.
- `dev-files.ts` also returns at its first line in production and in the browser.
- Production keeps the same code path, the same caches (`MERGED`, `CACHE`, the loader-to-words swap) and makes no extra file reads.

**Kitchen screens, dashboard, Manage.** They read their words through the same two loaders, so in development their messages now load from disk too. That is the only change to them. Nothing else in them is touched: no component, page, style or behaviour changed. That is inside what the task allows, so I didn't stop.

## 3. Production diff

`lib/i18n/messages.ts` and `lib/i18n/registry.ts` — `git diff HEAD` (67 lines added, 0 removed or changed):

```diff
diff --git a/lib/i18n/messages.ts b/lib/i18n/messages.ts
@@ -14,6 +14,30 @@ import type { Messages } from 'next-intl'
 import { DEFAULT_LOCALE, overrideChain, resolveLocale, type AppLocale } from './locales'
 import { deepMerge, type Tree } from './merge'
 import { LOCALE_FILES } from './locale-files'
+/* i18n-dev-reload:dev-start */
+// i18n-dev-reload (…comment…)
+import { devFileReading, devMessageFile } from './dev-files'
+const DEV_CACHE = new Map<AppLocale, { parts: Tree[]; merged: Messages }>()
+function devMessagesFor(l: AppLocale): Messages {
+  const parts: Tree[] = [devMessageFile(['en-GB.json']) ?? (enGB as Tree)]
+  for (const x of overrideChain(l)) {
+    if (!(x in OVERRIDES)) continue
+    const o = devMessageFile([`${x}.json`]) ?? fileOf(x)
+    if (o) parts.push(o)
+  }
+  const hit = DEV_CACHE.get(l)
+  if (hit && hit.parts.length === parts.length && hit.parts.every((p, i) => p === parts[i])) return hit.merged
+  const merged = parts.slice(1).reduce((acc, o) => deepMerge(acc, o), parts[0]) as unknown as Messages
+  DEV_CACHE.set(l, { parts, merged })
+  return merged
+}
+/* i18n-dev-reload:dev-end */
@@ -33,6 +57,9 @@ export function messagesFor(locale: string | null | undefined): Messages {
   const l = resolveLocale(locale)
+  /* i18n-dev-reload:dev-start */
+  if (process.env.NODE_ENV !== 'production' && devFileReading()) return devMessagesFor(l)
+  /* i18n-dev-reload:dev-end */
   let m = CACHE.get(l)

diff --git a/lib/i18n/registry.ts b/lib/i18n/registry.ts
@@ -22,6 +22,16 @@
 import { overrideChain, resolveLocale, LANGUAGE_BASES, type AppLocale } from './locales'
+/* i18n-dev-reload:dev-start */
+// i18n-dev-reload (…comment…)
+import { devFileReading, devNamespaceFile } from './dev-files'
+/* i18n-dev-reload:dev-end */
@@ -53,6 +63,12 @@ function wordsOf(locale: string, namespace: string): Tree | Loader | undefined {
+  /* i18n-dev-reload:dev-start */
+  if (process.env.NODE_ENV !== 'production' && LANGUAGES.get(locale)?.has(namespace)) {
+    const onDisk = devNamespaceFile(locale, namespace)
+    if (onDisk) return onDisk   // dev: the file as it stands (not stored over the loader, so the next ask reads it again)
+  }
+  /* i18n-dev-reload:dev-end */
   const byNs = LANGUAGES.get(locale)
@@ -146,12 +162,36 @@
+/* i18n-dev-reload:dev-start */
+const DEV_MERGED = new Map<string, { parts: Tree[]; merged: Tree }>()
+function devNamespaceMessages(l: AppLocale, namespace: string): Tree | undefined {
+  const e = ENTRIES.get(namespace)
+  if (!e) return undefined
+  const parts: Tree[] = [devNamespaceFile('en-GB', namespace) ?? e.base]
+  for (const x of overrideChain(l)) {
+    const w = devNamespaceFile(x, namespace) ?? e.overrides[x] ?? wordsOf(x, namespace)
+    if (isBranch(w) && Object.keys(w).length > 0) parts.push(w)
+  }
+  const key = `${l}|${namespace}`, hit = DEV_MERGED.get(key)
+  if (hit && hit.parts.length === parts.length && hit.parts.every((p, i) => p === parts[i])) return hit.merged
+  const merged = parts.slice(1).reduce((acc, o) => deepMerge(acc, o), parts[0])
+  DEV_MERGED.set(key, { parts, merged })
+  return merged
+}
+/* i18n-dev-reload:dev-end */
@@ export function namespaceMessages(locale: string | null | undefined, namespace: string): Tree | undefined {
   const l = resolveLocale(locale)
+  /* i18n-dev-reload:dev-start */
+  if (process.env.NODE_ENV !== 'production' && devFileReading()) return devNamespaceMessages(l, namespace)
+  /* i18n-dev-reload:dev-end */
   const key = `${l}|${namespace}`
```

The comment lines and doc comments are shortened to `(…comment…)` above. `node scripts/i18n-dev-reload-check.cjs --diff` prints the full diff, plus `lib/i18n/dev-files.ts`, which is new and 90 lines.

**With the marked blocks cut out, both files are byte-identical to HEAD (check a1). The production bundles of both are byte-identical to HEAD's (check a3).**

## 4. Checks — `scripts/i18n-dev-reload-check.cjs`

`node scripts/i18n-dev-reload-check.cjs` runs part (a). Part (a) is offline and needs no server: it uses read-only `git show` and esbuild into a temp folder. Last run: **all 34 checks passed.**

| # | What it proves | Result |
|---|---|---|
| a1 | `registry.ts` (4 blocks) and `messages.ts` (2 blocks), with the marked blocks cut out, are identical to `git show HEAD:<file>` | ✓ both |
| a2 | each block is declarations only, or opens with `if (process.env.NODE_ENV !== 'production' …)`; all 3 exports of `dev-files.ts` return at their first line in production; nothing at its top level reads the disk | ✓ 6 blocks + 2 |
| a3 | esbuild **production** bundles (NODE_ENV inlined, tree-shaken, syntax-minified as every production minifier does) of each loader, HEAD vs now: **byte-identical** (registry 7,471 bytes, messages 3,518 bytes), no fs, no `dev-files`. Development bundles do carry the reader (proves the check can see it). | ✓ |
| a4 | **runtime**, both loaders against a temp `messages/` folder. **Production:** an edited file is not seen, the same object comes back, `process.getBuiltinModule` is called **0 times**. **Development:** an unchanged file returns the same object (no re-parse); after editing **only the authored files** (no split), an edited German value, a new German key and a new English key all show on the next call, in both `namespaceMessages` and `messagesFor` | ✓ 7 checks |
| a5 | the cause, reproduced on HEAD's registry in development (§1) | ✓ |
| a6 | `next.config.ts` still precompiles. The dev reader's tree for `messages/en-GB.json` (6,221 messages, 3,908 compiled nodes), `en-US`, `de-DE`, `fr-FR`, `ar-SA` and `ja-JP` **equals next-intl's own catalog loader output** (run on the same file), leaf for leaf and prototype for prototype. `devNamespaceFile(de-DE, landingNew)` equals the compiled `messages/ns/de-DE/landingNew.json` that split writes. | ✓ 8 checks |

Part (a3) caught one thing on the way. A top-level `Object.freeze({})` in `dev-files.ts` counted as a side effect, so a single line of it survived into the production bundle. It is now a plain `{}` literal, and the bundles are identical again.

`npx tsc --noEmit`: 0 errors. ESLint on the four files: clean.

On the running server, after hot reload, every page I loaded returned 200 with no server errors: the preview for uk, de, sa and fr, plus `/uk`, `/de` and `/uk/features`. The German and French pages show placeholder messages formatted ("Die ersten 3 Monate komplett kostenlos", "Prêt en 15 minutes"), with no raw `{…}` in the visible text.

**Part (b), live, is not run yet: it needs the restart.** It runs with `node scripts/i18n-dev-reload-check.cjs --live` against `http://localhost:3000`:
- **b1 (en):** on `/dev/landing-preview?country=uk`, the feature strip's `aria-label` is `landingNew.strip.label`. The test takes the key **out** of `messages/en-GB.json` and checks the next page no longer shows "What HatchGrab does". It then **adds it back** with a probe value and checks the probe shows on the next page load. That is the "temporary test key added to the en messages" test.
  - It works on a key the page already renders because a brand-new English key that no code reads can't show on any page.
- **b2 (de):** a brand-new key `landingNav.i18nDevReloadProbe` in `messages/de-DE.json` must be in the next `?country=de` page. The German landingNav words are seeded into that page: 7 of 7 found today. A changed German value of the strip label must also show.
- **b3:** in `finally`, every edit is undone as a targeted one-key JSON change, never a whole-file overwrite, in case another task edits the same file meanwhile. The test then checks:
  - that `messages/en-GB.json`, `de-DE.json` and the three generated files it watches are byte-identical to how they started;
  - that `split-messages --check` passes;
  - that the page shows the original English again.
  - `split-messages` is never run during the test, because none is needed.

## 5. Things to know

- **Server-rendered words need neither a restart nor a split now.** That covers the whole new landing, every `translatorFor` / `getTranslations` / page seed, and every language. Edit `messages/<locale>.json` and refresh.
- **Words that client components render in the browser** come from the generated `messages/ns/…` JSON inside the JS bundle. Those are:
  - English words used by `useT` in a client component;
  - a language's namespace that the page didn't seed and loads on demand.

  The server can't hand those over from disk. They update on refresh after `node scripts/split-messages.cjs`, with no restart, because Turbopack hot-reloads the JSON. The commit-time sweep still needs the split anyway: the generated files are committed.
- **A brand-new namespace** (a new top-level key) still needs `split-messages`, which writes its new catalog module, and a code import.
- **Cost in development:** one `stat` per authored file per lookup. A changed file is re-parsed and recompiled once: en-GB is about 6,200 messages, a fraction of a second. No measurable slowdown on page loads.

## 6. Restart, then

1. **Now:** restart the dev server once. It is the last restart this change needs.
2. Then I run:
   - `node scripts/i18n-dev-reload-check.cjs --live`, which is part (b), the key added and removed with no restart;
   - `scripts/landing-page-12-screens.cjs`, so the German, French and Arabic strip checks run, including the four RTL icon checks fixed earlier.

   I'll add the results to this report.

## 7. What went wrong on the way (the running dev server)

The running server hot-reloads `lib/i18n/*`, so each version of the fix went live on localhost as I saved it:

1. **The first version read raw JSON.** It missed that next-intl precompiles messages. For a few minutes, a message with a placeholder or plural, read through the dev path, could have shown unformatted (`{count}`). Words without placeholders, like the strip, were unaffected.
2. **The second version compiled messages but kept icu-minify's null-prototype plural objects.** For a few minutes, a page that hands such words to a client component returned **500**. I saw it on `/dev/landing-preview?country=de`: "Only plain objects … can be passed to Client Components … null prototypes are not supported".
3. **Fixed by the JSON round-trip.** The page is back to 200 with every word formatted. Check a6 now compares prototypes, so a repeat fails the check rather than a page.

If you had localhost open in the last half hour and saw raw `{…}` or a German error page, that was this. A refresh shows it right now. Production was never affected (a1, a3).

## 8. Prompt

No span arrived garbled, and no instructions contradict each other. One small point: the task limits my edits to "the i18n message-loading code, the check script and the report", while part (b) asks me to add a test key to the en messages. I read part (b) as allowing that temporary edit. It is undone in `finally` and checked byte-identical afterwards.

## Files

- new: `lib/i18n/dev-files.ts`, `scripts/i18n-dev-reload-check.cjs`, `docs/i18n-dev-reload-report.md`
- changed (dev blocks only): `lib/i18n/registry.ts`, `lib/i18n/messages.ts`
- all uncommitted
