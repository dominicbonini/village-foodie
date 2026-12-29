// scripts/_reports-one-2-keys.cjs — reports-one-2 (29 December 2026, docs/reports-one-2-report.md): what this round added to shared
// lists, for the older harnesses that read those lists as their round left them. A MODULE, not a harness (shared_modules).
//   withoutRouteLists(route)  app/api/manage/route.ts with the 'summary_pdf_link' lines (and their one-line comments) taken out of the
//                             known-actions, staff-blocked and demo-blocked lists — exactly those lines; nothing else changes.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'

function withoutRouteLists(route) {
  return route
    .replace(/\n *\/\/ reports-one-2: the apps' Sales summary PDF[^\n]*\n *'summary_pdf_link',/g, '')
    .replace(/\n *'summary_pdf_link', *\/\/ reports-one-2[^\n]*/g, '')
}

module.exports = { withoutRouteLists }
