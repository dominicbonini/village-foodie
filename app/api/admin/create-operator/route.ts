import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/lib/supabase/server'
// emails-i18n-1 (15 December 2026): the welcome email is Dominic's new wording, in the truck's language, and every attempt is recorded
// (lib/operator-welcome-server.ts → public.operator_welcome_emails) so Admin can show it and resend it.
import { generateTempPassword, sendAndRecordWelcome } from '@/lib/operator-welcome-server'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function POST(req: NextRequest) {
  const supabaseAuth = await createSupabaseServerClient()
  let { data: { user } } = await supabaseAuth.auth.getUser()   // WEB (cookie) — unchanged, resolves first
  // ADDITIVE (native app): no cookie → validate the Bearer session. Only reached when there's no cookie
  // user AND an Authorization header is present; a browser never enters it → web path byte-for-byte unchanged.
  if (!user) {
    const authz = req.headers.get('authorization')
    const jwt = authz?.startsWith('Bearer ') ? authz.slice(7) : null
    if (jwt) {
      const { data: { user: bearerUser } } = await supabase.auth.getUser(jwt)
      if (bearerUser) user = bearerUser
    }
  }
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const { data: caller } = await supabase.from('operators').select('id, is_admin').eq('auth_user_id', user.id).single()
  if (!caller?.is_admin) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await req.json()
  const truckId = body?.truckId
  // emails-i18n-1 / mondo-account-1's open item: the login email is saved trimmed and in lower case. Forgot-password and the
  // change-email check lowercase what is typed and then need an exact match, so a capital here locked the owner out of a reset.
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email || !email.includes('@')) return NextResponse.json({ error: 'Enter the owner\'s email address.' }, { status: 400 })

  // The truck's name and country, for the shadow exclusion below (the welcome email reads its own facts).
  const { data: truckData } = await supabase
    .from('trucks')
    .select('name, country')
    .eq('id', truckId)
    .single()

  const tempPassword = generateTempPassword()

  // Create Supabase Auth user
  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { must_change_password: true },
  })

  if (authError) {
    return NextResponse.json({ error: authError.message }, { status: 400 })
  }

  // Create operator record
  const { data: operator, error: opError } = await supabase
    .from('operators')
    .insert({
      auth_user_id: authData.user.id,
      email,
      name: email.split('@')[0],
    })
    .select('id')
    .single()

  if (opError) {
    return NextResponse.json({ error: opError.message }, { status: 500 })
  }

  // Link operator to truck
  const { error: truckError } = await supabase
    .from('trucks')
    .update({ operator_id: operator.id })
    .eq('id', truckId)

  if (truckError) {
    console.error('Failed to link operator to truck:', truckError.message)
    return NextResponse.json({
      ok: true,
      tempPassword,
      operatorId: operator.id,
      warning: 'Account created but truck link failed: ' + truckError.message,
    })
  }

  // GRADUATION HOOK: this truck now takes orders via HatchGrab, so its scraped SHADOW must never surface
  // publicly — the truck's public schedule comes solely from its confirmation-gated truck_events. Exclude the
  // shadow by (case-insensitive) name match. Best-effort; never blocks account creation. If the scraped name
  // differs, an admin can tick "Excluded" on that discovery row manually.
  try {
    const shadowName = (truckData?.name || '').trim()
    if (shadowName) {
      // Phase 2D-2: only the shadow in the truck's OWN country — a same-named truck elsewhere is someone else.
      await supabase.from('discovery_trucks').update({ excluded: true }).ilike('name', shadowName).eq('country', truckData?.country || 'GB')
    }
  } catch (e) {
    console.error('[create-operator] shadow-exclusion failed:', e)
  }

  // The welcome email (emails-i18n-1): Dominic's wording in the truck's language, sent and RECORDED — a failure is shown in Admin
  // on the truck ("Welcome email failed") with "Resend welcome email", never only in a server log.
  const welcome = await sendAndRecordWelcome({ db: supabase as never }, {
    operatorId: operator.id, truckId, email, password: tempPassword, kind: 'created', sentBy: (caller as { id?: string }).id ?? null,
  })

  return NextResponse.json({
    ok: true, tempPassword, operatorId: operator.id,
    welcome: { status: welcome.result.ok ? 'sent' : 'failed', error: welcome.result.ok ? null : welcome.result.error, attemptedAt: welcome.attemptedAt, recorded: welcome.recorded },
  })
}
