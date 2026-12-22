// lib/faq/links.ts — seo-wording (22 December 2026, docs/seo-wording-report.md): LINKS IN AN FAQ ANSWER. Pure (browser-safe).
//
// An answer may carry a link written as "[words](URL)" — in practice "[the comparison page]({comparison.url})", whose token fills in
// the country's own comparison page (lib/faq/live-values.ts). After the tokens are filled:
//   • `plain` is the answer as a reader sees it, the words without the brackets or the address — the FAQ page's FAQPage JSON-LD and
//     /llms.txt use it, so the structured data is the visible text exactly;
//   • `parts` is the same text in pieces, each link's words with its address, for components/faq/FaqDetails.tsx to draw.
// ⛔ ONLY HatchGrab's own pages become links (https://www.hatchgrab.com/…). Anything else stays exactly as written.
import { HATCHGRAB_ORIGIN } from '@/lib/marketing-country'

export type AnswerPart = { text: string; href?: string }

const LINK = /\[([^\][]+)\]\((https:\/\/[^()\s]+)\)/g

export function answerLinks(text: string): { plain: string; parts: AnswerPart[] | null } {
  const parts: AnswerPart[] = []
  let at = 0, linked = false
  for (const m of text.matchAll(LINK)) {
    if (!m[2].startsWith(`${HATCHGRAB_ORIGIN}/`)) continue
    if (m.index! > at) parts.push({ text: text.slice(at, m.index) })
    parts.push({ text: m[1], href: m[2] })
    at = m.index! + m[0].length
    linked = true
  }
  if (!linked) return { plain: text, parts: null }
  if (at < text.length) parts.push({ text: text.slice(at) })
  return { plain: parts.map(p => p.text).join(''), parts }
}
