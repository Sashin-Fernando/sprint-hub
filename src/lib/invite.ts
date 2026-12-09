import { supabase } from './supabase'
import type { Role } from './types'

export interface InviteResult {
  athlete_id?: string
  uid?: string
  email?: string
  ok: boolean
  email_status: string
  sms_status: string
  error?: string
}

/** Call the `invite` Edge Function: e-mail invitation + SMS with the athlete ID. */
export async function sendInvitations(athleteIds: string[]): Promise<InviteResult[]> {
  const { data, error } = await supabase.functions.invoke('invite', {
    body: { type: 'athletes', athlete_ids: athleteIds, redirect_to: `${window.location.origin}/set-password` },
  })
  if (error) throw await readFnError(error)
  return (data?.results ?? []) as InviteResult[]
}

/**
 * Invite many athletes, 20 per call to the Edge Function (it accepts up to 50).
 * `onProgress` is called after each chunk with that chunk's results.
 */
export async function inviteMany(athleteIds: string[], onProgress?: (chunk: InviteResult[], done: number) => void): Promise<InviteResult[]> {
  const all: InviteResult[] = []
  for (let i = 0; i < athleteIds.length; i += 20) {
    const out = await sendInvitations(athleteIds.slice(i, i + 20))
    all.push(...out)
    onProgress?.(out, Math.min(athleteIds.length, i + 20))
  }
  return all
}

export async function inviteStaff(input: { email: string; full_name: string; role: Role; organisation_id: string | null }) {
  const { data, error } = await supabase.functions.invoke('invite', {
    body: { type: 'staff', ...input, redirect_to: `${window.location.origin}/set-password` },
  })
  if (error) throw await readFnError(error)
  return data as { ok: boolean; error?: string }
}

async function readFnError(error: unknown): Promise<Error> {
  // FunctionsHttpError carries the response; surface its JSON message if present
  const ctx = (error as { context?: Response }).context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json()
      if (body?.error) return new Error(body.error)
    } catch {
      /* fall through */
    }
  }
  return error instanceof Error ? error : new Error('The invitation service did not respond')
}
