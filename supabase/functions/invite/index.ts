// Sprint Hub: the one Edge Function.
//
// POST { type: "athletes", athlete_ids: string[], redirect_to?: string }
//   For each athlete: creates (or re-sends) a Supabase Auth invitation e-mail
//   carrying the athlete ID, links the new account to the athlete record, and
//   sends an SMS with the athlete ID. Callers must be admin or data_officer.
//
// POST { type: "staff", email, full_name, role, organisation_id?, redirect_to? }
//   Invites a staff member. Callers must be admin.
//
// Secrets (supabase secrets set ...):
//   SMS_PROVIDER         "twilio" | "notifylk" | "none" (default "none": SMS is logged, not sent)
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
//   NOTIFYLK_USER_ID, NOTIFYLK_API_KEY, NOTIFYLK_SENDER_ID
//   APP_URL              e.g. https://sprints.example.lk (used when redirect_to is not sent)
//   APP_NAME             default "Sprint Hub"
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const APP_NAME = Deno.env.get('APP_NAME') ?? 'Sprint Hub'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // Who is calling? Verify the JWT and read their role.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: userData, error: userErr } = await admin.auth.getUser(token)
  if (userErr || !userData.user) return json({ error: 'Not signed in' }, 401)
  const { data: caller } = await admin.from('profiles').select('role').eq('id', userData.user.id).single()
  const role = caller?.role as string | undefined

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Body must be JSON' }, 400)
  }

  const redirectTo = safeRedirect(body.redirect_to)

  if (body.type === 'staff') {
    if (role !== 'admin') return json({ error: 'Only administrators can invite staff' }, 403)
    return json(await inviteStaff(admin, body, redirectTo))
  }

  if (body.type === 'athletes') {
    if (role !== 'admin' && role !== 'data_officer') return json({ error: 'Only administrators and data officers can send invitations' }, 403)
    const ids = Array.isArray(body.athlete_ids) ? (body.athlete_ids as string[]).slice(0, 50) : []
    if (!ids.length) return json({ error: 'athlete_ids is empty' }, 400)
    const results = []
    for (const id of ids) results.push(await inviteAthlete(admin, id, redirectTo, userData.user.id))
    return json({ results })
  }

  return json({ error: 'type must be "athletes" or "staff"' }, 400)
})

/** Only allow redirects back to the app's own origin(s). */
function safeRedirect(value: unknown): string | undefined {
  const appUrl = Deno.env.get('APP_URL')
  const fallback = appUrl ? `${appUrl.replace(/\/$/, '')}/set-password` : undefined
  if (typeof value !== 'string') return fallback
  try {
    const u = new URL(value)
    if (appUrl && u.origin !== new URL(appUrl).origin) return fallback
    return u.toString()
  } catch {
    return fallback
  }
}

async function inviteAthlete(admin: SupabaseClient, athleteId: string, redirectTo: string | undefined, sentBy: string) {
  const { data: a } = await admin
    .from('athletes')
    .select('id, uid, first_name, last_name, user_id, status, athlete_contacts(email, phone, guardian_phone)')
    .eq('id', athleteId)
    .single()
  if (!a) return { athlete_id: athleteId, ok: false, email_status: 'skipped', sms_status: 'skipped', error: 'Athlete not found' }

  const contact = (Array.isArray(a.athlete_contacts) ? a.athlete_contacts[0] : a.athlete_contacts) as
    | { email: string | null; phone: string | null; guardian_phone: string | null }
    | null
  const email = contact?.email ?? null
  const phone = contact?.phone ?? contact?.guardian_phone ?? null
  const fullName = `${a.first_name} ${a.last_name}`
  let emailStatus = 'skipped'
  let smsStatus = 'skipped'
  const errors: string[] = []

  if (a.status === 'active') {
    return { athlete_id: a.id, uid: a.uid, ok: false, email_status: 'skipped', sms_status: 'skipped', error: 'Account already active' }
  }

  // 1. E-mail invitation (Supabase Auth sends it using the "Invite user" template)
  if (email) {
    const meta = { full_name: fullName, athlete_uid: a.uid, app_name: APP_NAME }
    let userId: string | null = a.user_id
    const { data: inv, error } = await admin.auth.admin.inviteUserByEmail(email, { data: meta, redirectTo })
    if (!error && inv.user) {
      userId = inv.user.id
      emailStatus = 'sent'
    } else if (error && /already/i.test(error.message)) {
      // Invited before but never finished: send a fresh sign-in link instead.
      const { error: otpErr } = await admin.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: false } })
      if (otpErr) {
        emailStatus = 'failed'
        errors.push(otpErr.message)
      } else emailStatus = 'sent'
      if (!userId) {
        const { data: prof } = await admin.from('profiles').select('id').ilike('email', email).maybeSingle()
        userId = prof?.id ?? null
      }
    } else {
      emailStatus = 'failed'
      errors.push(error?.message ?? 'Invite failed')
    }

    if (userId) {
      await admin.from('profiles').update({ role: 'athlete', athlete_id: a.id, full_name: fullName }).eq('id', userId)
      await admin.from('athletes').update({ user_id: userId }).eq('id', a.id)
    }
  }

  // 2. SMS with the athlete ID
  if (phone) {
    const text =
      `${APP_NAME}: Hi ${a.first_name}, you are registered with athlete ID ${a.uid}. ` +
      (email ? `Check ${maskEmail(email)} for your link to set a password.` : 'Ask your data entry officer for your sign-in link.')
    const res = await sendSms(phone, text)
    smsStatus = res.status
    if (res.error) errors.push(`SMS: ${res.error}`)
  }

  const ok = emailStatus === 'sent' || smsStatus === 'sent' || smsStatus === 'logged'
  if (ok) await admin.from('athletes').update({ status: 'invited' }).eq('id', a.id).neq('status', 'active')

  await admin.from('invitations').insert({
    athlete_id: a.id,
    email,
    phone,
    email_status: emailStatus,
    sms_status: smsStatus,
    error: errors.join('; ') || null,
    sent_by: sentBy,
  })

  return { athlete_id: a.id, uid: a.uid, email: email ?? undefined, ok, email_status: emailStatus, sms_status: smsStatus, error: errors.join('; ') || undefined }
}

async function inviteStaff(admin: SupabaseClient, body: Record<string, unknown>, redirectTo: string | undefined) {
  const email = String(body.email ?? '').trim().toLowerCase()
  const fullName = String(body.full_name ?? '').trim()
  const role = String(body.role ?? '')
  const orgId = body.organisation_id ? String(body.organisation_id) : null
  if (!email || !fullName) return { ok: false, error: 'Name and e-mail are required' }
  if (!['admin', 'data_officer', 'coach'].includes(role)) return { ok: false, error: 'Role must be admin, data_officer or coach' }

  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName, app_name: APP_NAME }, redirectTo })
  if (error || !data.user) return { ok: false, error: error?.message ?? 'Invite failed' }
  await admin.from('profiles').update({ role, full_name: fullName, organisation_id: role === 'coach' ? orgId : null }).eq('id', data.user.id)
  return { ok: true }
}

function maskEmail(email: string) {
  const [u, d] = email.split('@')
  return `${u!.slice(0, 2)}***@${d}`
}

/** Sri Lankan numbers: 0771234567 -> +94771234567 */
function normalisePhone(p: string) {
  const digits = p.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) return digits
  if (digits.startsWith('94')) return `+${digits}`
  if (digits.startsWith('0')) return `+94${digits.slice(1)}`
  return `+${digits}`
}

async function sendSms(rawPhone: string, text: string): Promise<{ status: string; error?: string }> {
  const provider = (Deno.env.get('SMS_PROVIDER') ?? 'none').toLowerCase()
  const phone = normalisePhone(rawPhone)
  try {
    if (provider === 'twilio') {
      const sid = Deno.env.get('TWILIO_ACCOUNT_SID')
      const tok = Deno.env.get('TWILIO_AUTH_TOKEN')
      const from = Deno.env.get('TWILIO_FROM')
      if (!sid || !tok || !from) return { status: 'failed', error: 'Twilio secrets missing' }
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${sid}:${tok}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: phone, From: from, Body: text }),
      })
      if (!r.ok) return { status: 'failed', error: `Twilio ${r.status}: ${(await r.text()).slice(0, 200)}` }
      return { status: 'sent' }
    }
    if (provider === 'notifylk') {
      const userId = Deno.env.get('NOTIFYLK_USER_ID')
      const key = Deno.env.get('NOTIFYLK_API_KEY')
      const sender = Deno.env.get('NOTIFYLK_SENDER_ID') ?? 'NotifyDEMO'
      if (!userId || !key) return { status: 'failed', error: 'Notify.lk secrets missing' }
      const q = new URLSearchParams({ user_id: userId, api_key: key, sender_id: sender, to: phone.replace(/^\+/, ''), message: text })
      const r = await fetch(`https://app.notify.lk/api/v1/send?${q}`)
      const out = await r.json().catch(() => ({}))
      if (!r.ok || out.status !== 'success') return { status: 'failed', error: `Notify.lk: ${JSON.stringify(out).slice(0, 200)}` }
      return { status: 'sent' }
    }
    console.log(`[sms:none] to ${phone}: ${text}`)
    return { status: 'logged' }
  } catch (e) {
    return { status: 'failed', error: e instanceof Error ? e.message : String(e) }
  }
}
