// app/api/admin/welcome-email/route.ts — emails-i18n-1 (15 December 2026, docs/emails-i18n-1-report.md Part C): the operator welcome
// email's status on a truck, and its resend. ADMIN ONLY (the same check as /api/admin/create-operator).
//
//   GET  ?truckId=…                         → { welcome: latest attempt | null, hasOwner }
//   POST { truckId, newPassword: false }    → "Resend welcome email": the same email WITHOUT any password. Nothing about the login
//                                             changes; the password is never stored, so it cannot be shown again.
//   POST { truckId, newPassword: true }     → "Resend with a new temporary password": a new temporary password (the same rule as
//                                             create-operator), must_change_password set again, the email sent with it, and the
//                                             password returned to Admin to show, exactly as create-operator does.
// Every attempt is recorded (public.operator_welcome_emails), sent or failed.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { generateTempPassword, sendAndRecordWelcome, welcomeStatusFor } from '@/lib/operator-welcome-server'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

/** The signed-in admin's operator id, or null (cookie first, then the native app's Bearer session). */
async function adminOperatorId(req: NextRequest): Promise<string | null> {
  const supabaseAuth = await createSupabaseServerClient()
  let { data: { user } } = await supabaseAuth.auth.getUser()
  if (!user) {
    const authz = req.headers.get('authorization')
    const jwt = authz?.startsWith('Bearer ') ? authz.slice(7) : null
    if (jwt) {
      const { data: { user: bearerUser } } = await supabase.auth.getUser(jwt)
      if (bearerUser) user = bearerUser
    }
  }
  if (!user) return null
  const { data: caller } = await supabase.from('operators').select('id, is_admin').eq('auth_user_id', user.id).single()
  return caller?.is_admin ? String(caller.id) : null
}

async function ownerOf(truckId: string): Promise<{ id: string; email: string | null; authUserId: string | null } | null> {
  const { data: truck } = await supabase.from('trucks').select('operator_id').eq('id', truckId).maybeSingle()
  const opId = (truck as { operator_id?: string | null } | null)?.operator_id
  if (!opId) return null
  const { data: op } = await supabase.from('operators').select('id, email, auth_user_id').eq('id', opId).maybeSingle()
  if (!op) return null
  return { id: String(op.id), email: (op.email as string | null) ?? null, authUserId: (op.auth_user_id as string | null) ?? null }
}

export async function GET(req: NextRequest) {
  if (!(await adminOperatorId(req))) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const truckId = req.nextUrl.searchParams.get('truckId') ?? ''
  if (!truckId) return NextResponse.json({ error: 'No truck given.' }, { status: 400 })
  try {
    const [welcome, owner] = await Promise.all([welcomeStatusFor(supabase as never, truckId), ownerOf(truckId)])
    return NextResponse.json({ welcome, hasOwner: !!owner })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the welcome email status.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const adminId = await adminOperatorId(req)
  if (!adminId) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const body = await req.json().catch(() => null) as { truckId?: unknown; newPassword?: unknown } | null
  const truckId = typeof body?.truckId === 'string' ? body.truckId : ''
  const newPassword = body?.newPassword === true
  if (!truckId) return NextResponse.json({ error: 'No truck given.' }, { status: 400 })

  const owner = await ownerOf(truckId)
  if (!owner?.email) return NextResponse.json({ error: 'This truck has no owner account with an email address.' }, { status: 409 })

  let tempPassword: string | null = null
  if (newPassword) {
    if (!owner.authUserId) return NextResponse.json({ error: 'This owner has no login to set a password on.' }, { status: 409 })
    tempPassword = generateTempPassword()
    // The same as create-operator: a temporary password and must_change_password, so the owner chooses their own at the next login.
    const { error } = await supabase.auth.admin.updateUserById(owner.authUserId, {
      password: tempPassword,
      user_metadata: { must_change_password: true },
    })
    if (error) return NextResponse.json({ error: `The new password could not be set, so nothing was sent: ${error.message}` }, { status: 500 })
  }

  const r = await sendAndRecordWelcome({ db: supabase as never }, {
    operatorId: owner.id, truckId, email: owner.email, password: tempPassword,
    kind: newPassword ? 'resend_new_password' : 'resend', sentBy: adminId,
  })
  return NextResponse.json({
    ok: true,
    welcome: { kind: newPassword ? 'resend_new_password' : 'resend', status: r.result.ok ? 'sent' : 'failed', attemptedAt: r.attemptedAt, providerMessageId: r.result.ok ? r.result.messageId : null, error: r.result.ok ? null : r.result.error, locale: r.locale },
    recorded: r.recorded,
    // Shown to the admin once, as create-operator shows the first one. Only when they chose a new password.
    ...(tempPassword ? { tempPassword } : {}),
  })
}
