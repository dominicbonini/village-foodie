// lib/card-terminals-server.ts — seo-wording-2 (22 December 2026): the card terminal brands (public.card_terminal_brands). SERVER ONLY.
// `strict` (the marketing pages' cached FAQ read): a failed read THROWS, so a page without the brands is never kept. Otherwise a failed
// read is logged and reads none (the FAQ then says "your existing card terminal" with no brand — never a wrong brand).
// Before migration 20261177 has run there is no table: that is no brands, not an error.
import 'server-only'
import { terminalBrandsOf, type TerminalBrand } from '@/lib/card-terminals'

const missingTable = (e: { message: string; code?: string }) => e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message)

export async function readCardTerminalBrands(strict = false): Promise<TerminalBrand[]> {
  try {
    const { supabase } = await import('@/lib/supabase')
    const { data, error } = await supabase.from('card_terminal_brands').select('brand, display_name, position, countries')
    if (error) {
      if (missingTable(error)) return []
      throw new Error(`card terminal brands: ${error.message}`)
    }
    return terminalBrandsOf(data)
  } catch (e) {
    if (strict) throw e
    console.error('[faq] could not read the card terminal brands; none are named:', e instanceof Error ? e.message : e)
    return []
  }
}
