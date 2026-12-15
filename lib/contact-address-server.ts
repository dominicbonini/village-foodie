// lib/contact-address-server.ts — faq-email-1 (14 December 2026): the mail aliases list (outreach_settings 'mail_aliases'), READ ONLY,
// for lib/contact-address.ts countryEmail. SERVER ONLY (service role: outreach_settings is not readable by the public).
// The Inbox reads the same row its own way (lib/inbox/read-model.ts); this file writes nothing and changes nothing there.
import 'server-only'
import { ALIASES_KEY, parseAliases } from '@/lib/inbox/aliases'

/** The aliases (lower case, @hatchgrab.com only). THROWS on a failed read — the caller decides (the public FAQ falls back to
 *  hello@ everywhere and logs; the shared cache keeps nothing that throws). An absent row → []. */
export async function readMailAliases(): Promise<string[]> {
  const { supabase } = await import('@/lib/supabase')
  const { data, error } = await supabase.from('outreach_settings').select('value').eq('key', ALIASES_KEY).maybeSingle()
  if (error) throw new Error(`mail aliases: ${error.message}`)
  return parseAliases((data as { value?: unknown } | null)?.value)
}
