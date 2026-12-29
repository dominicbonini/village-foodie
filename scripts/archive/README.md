# scripts/archive

Checks kept for the record that no longer run. Each one mounted or bundled code that has since been removed, so it cannot start. They are left as they were, and their `require('./…')` paths are left pointing at `scripts/`. They are not in `scripts/harnesses.json`, and `run-harnesses.cjs` does not look in this folder.

| File | Retired | Why | What checks it now |
|---|---|---|---|
| reports-sales-1-screens.cjs | 29 Dec 2026 (reports-one-2) | It bundled ReportsTab and Settings › Accounting, which were replaced by Reports › Sales in reports-one-1 | scripts/reports-one-1-screens.cjs |
| reports-layout-1-screens.cjs | 29 Dec 2026 (reports-one-2) | It bundled ReportsTab | scripts/reports-one-1-screens.cjs |
| reports-layout-1-live.cjs | 29 Dec 2026 (reports-one-2) | It opened the old Reports layout | scripts/reports-one-1-screens.cjs |
| accounting-1-screens.cjs | 29 Dec 2026 (reports-one-2) | It mounted Settings › Accounting, which was removed in reports-one-1. It is still read as text by reports-sales-1.cjs, which uses it as the preview fixture | scripts/reports-one-1-screens.cjs |
| costs-accounts-1-screens.cjs | 29 Dec 2026 (reports-one-2) | It mounted ReportsTab. The Menu item editor's "Cost to make" is still live | scripts/reports-one-1-screens.cjs ("what the retired screens checked") |
