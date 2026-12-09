import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CheckCircle2, Download, Mail, MessageSquare, Send, Upload, XCircle } from 'lucide-react'
import { supabase, errorText } from '../lib/supabase'
import { useOrganisations } from '../lib/data'
import { parseCsv, downloadCsv } from '../lib/csv'
import { inviteMany, type InviteResult } from '../lib/invite'
import { AGE_GROUPS, type Athlete } from '../lib/types'
import { ageGroupFor, birthYearsFor, fmtDate } from '../lib/format'
import { Alert, AthleteLink, Badge, Button, Card, CardHeader, Empty, Input, PageHeader, Select, Spinner, Table, cx } from '../components/ui'
import { FileDrop } from '../components/FileDrop'

interface Contact { email: string | null; phone: string | null; guardian_name: string | null; guardian_phone: string | null }
type Row = Athlete & { contact: Contact | null; last_invite: { sent_at: string; email_status: string; sms_status: string } | null }

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const CONTACT_KEYS = ['email', 'phone', 'guardian_name', 'guardian_phone'] as const

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
const canInvite = (r: Pick<Row, 'status' | 'contact'>) => r.status !== 'active' && !!(r.contact?.email || r.contact?.phone || r.contact?.guardian_phone)

/** Load athletes (with contact details and their latest invitation) for the current filters. */
async function loadRows(f: { org: string; orgType?: 'school' | 'club'; status: string; group: string; sex: string; q: string }): Promise<Row[]> {
  const out: Row[] = []
  for (let from = 0; ; from += 1000) {
    let query = supabase
      .from('athletes')
      .select('*, athlete_contacts(email, phone, guardian_name, guardian_phone)')
      .order('last_name')
      .order('first_name')
      .range(from, from + 999)
    if (f.org) query = f.orgType === 'club' ? query.eq('club_id', f.org) : query.eq('school_id', f.org)
    if (f.status === 'not_invited') query = query.eq('status', 'registered')
    else if (f.status === 'pending') query = query.in('status', ['registered', 'invited'])
    else if (f.status) query = query.eq('status', f.status)
    if (f.sex) query = query.eq('sex', f.sex)
    if (f.group) {
      const { from: y1, to: y2 } = birthYearsFor(f.group)
      query = query.gte('dob', `${y1}-01-01`).lte('dob', `${y2}-12-31`)
    }
    const term = f.q.trim().replace(/[%,()]/g, ' ')
    if (term) {
      if (/^sla-?\d+/i.test(term)) query = query.ilike('uid', `${term.toUpperCase()}%`)
      else for (const w of term.split(/\s+/)) query = query.or(`first_name.ilike.%${w}%,last_name.ilike.%${w}%`)
    }
    const { data, error } = await query
    if (error) throw error
    const page = (data ?? []) as (Athlete & { athlete_contacts: Contact | Contact[] | null })[]
    for (const a of page) {
      const { athlete_contacts, ...rest } = a
      out.push({ ...rest, contact: one(athlete_contacts), last_invite: null })
    }
    if (page.length < 1000) break
  }
  // latest invitation per athlete
  const ids = out.map((r) => r.id)
  const latest = new Map<string, Row['last_invite']>()
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await supabase
      .from('invitations')
      .select('athlete_id, sent_at, email_status, sms_status')
      .in('athlete_id', ids.slice(i, i + 150))
      .order('sent_at', { ascending: false })
    for (const inv of (data ?? []) as { athlete_id: string; sent_at: string; email_status: string; sms_status: string }[])
      if (!latest.has(inv.athlete_id)) latest.set(inv.athlete_id, inv)
  }
  for (const r of out) r.last_invite = latest.get(r.id) ?? null
  return out
}

export default function Invite() {
  const [params, setParams] = useSearchParams()
  const { orgs, byId } = useOrganisations()
  const org = params.get('org') ?? ''
  const [status, setStatus] = useState(params.get('status') ?? 'pending')
  const [group, setGroup] = useState('')
  const [sex, setSex] = useState('')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [results, setResults] = useState<Record<string, InviteResult>>({})
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [sendingOne, setSendingOne] = useState<string | null>(null)
  const [error, setError] = useState('')

  const orgType = org ? byId.get(org)?.type : undefined
  const orgObj = org ? byId.get(org) : undefined

  const reload = useCallback(async () => {
    setLoadError('')
    try {
      setRows(await loadRows({ org, orgType, status, group, sex, q }))
    } catch (e) {
      setLoadError(errorText(e))
      setRows([])
    }
  }, [org, orgType, status, group, sex, q])

  useEffect(() => {
    if (org && !orgType && !orgs.length) return // wait for organisations to load
    const t = setTimeout(() => void reload(), 200)
    return () => clearTimeout(t)
  }, [reload, org, orgType, orgs.length])

  useEffect(() => setSelected(new Set()), [org, status, group, sex, q])

  const invitable = useMemo(() => (rows ?? []).filter(canInvite), [rows])
  const notInvited = useMemo(() => invitable.filter((r) => r.status === 'registered'), [invitable])

  async function invite(ids: string[]) {
    if (!ids.length) return
    setError('')
    setBusy({ done: 0, total: ids.length })
    try {
      await inviteMany(ids, (chunk, done) => {
        setBusy({ done, total: ids.length })
        setResults((m) => {
          const n = { ...m }
          for (const r of chunk) if (r.athlete_id) n[r.athlete_id] = r
          return n
        })
      })
      setSelected(new Set())
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(null)
    void reload()
  }

  async function inviteOne(id: string) {
    setSendingOne(id)
    await invite([id])
    setSendingOne(null)
  }

  function exportCsv() {
    if (!rows) return
    const name = orgObj ? orgObj.code.toLowerCase() : 'all'
    downloadCsv(
      `athletes_${name}_${new Date().toISOString().slice(0, 10)}.csv`,
      rows.map((r) => ({
        athlete_uid: r.uid,
        first_name: r.first_name,
        last_name: r.last_name,
        dob: r.dob,
        sex: r.sex,
        age_group: ageGroupFor(r.dob),
        school_code: r.school_id ? (byId.get(r.school_id)?.code ?? '') : '',
        club_code: r.club_id ? (byId.get(r.club_id)?.code ?? '') : '',
        email: r.contact?.email ?? '',
        phone: r.contact?.phone ?? '',
        guardian_name: r.contact?.guardian_name ?? '',
        guardian_phone: r.contact?.guardian_phone ?? '',
        account_status: r.status,
        last_invited: r.last_invite?.sent_at.slice(0, 10) ?? '',
      })),
    )
  }

  const setOrg = (v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set('org', v)
    else p.delete('org')
    setParams(p, { replace: true })
  }

  const allSelectable = rows?.filter(canInvite) ?? []
  const allChecked = allSelectable.length > 0 && allSelectable.every((r) => selected.has(r.id))

  return (
    <>
      <PageHeader
        eyebrow="Athletes"
        title="Invite athletes"
        description="Invite athletes by school or club, a few at a time, or one by one. Export a school's or club's list as CSV, fill in any missing e-mails and phone numbers, then upload it here to save the contacts and send the invitations."
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <div className="grid gap-3 md:grid-cols-6">
              <Select value={org} onChange={(e) => setOrg(e.target.value)} aria-label="School or club" className="md:col-span-2">
                <option value="">All schools and clubs</option>
                <optgroup label="Schools">
                  {orgs.filter((o) => o.type === 'school').map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Clubs">
                  {orgs.filter((o) => o.type === 'club').map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </optgroup>
              </Select>
              <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Account status">
                <option value="pending">Not active yet</option>
                <option value="not_invited">Never invited</option>
                <option value="invited">Invited, not active</option>
                <option value="active">Active</option>
                <option value="">Any status</option>
              </Select>
              <Select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Age group">
                <option value="">All age groups</option>
                {AGE_GROUPS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </Select>
              <Select value={sex} onChange={(e) => setSex(e.target.value)} aria-label="Sex">
                <option value="">Girls and boys</option>
                <option value="F">Girls</option>
                <option value="M">Boys</option>
              </Select>
              <Input placeholder="Name or SLA-…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </Card>

          <Card>
            <CardHeader
              title={rows ? `${rows.length} athlete${rows.length === 1 ? '' : 's'}${orgObj ? ` · ${orgObj.name}` : ''}` : 'Athletes'}
              subtitle={rows ? `${notInvited.length} never invited · ${invitable.length} can be invited (have an e-mail or phone and no active account)` : undefined}
              action={
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={exportCsv} disabled={!rows?.length}>
                    <Download className="size-4" /> Export CSV
                  </Button>
                  {selected.size > 0 ? (
                    <Button variant="accent" disabled={!!busy} onClick={() => void invite([...selected])}>
                      <Send className="size-4" /> Invite {selected.size} selected
                    </Button>
                  ) : (
                    <Button variant="accent" disabled={!!busy || !notInvited.length} onClick={() => void invite(notInvited.map((r) => r.id))}>
                      <Send className="size-4" /> Invite all {notInvited.length} not invited
                    </Button>
                  )}
                </div>
              }
            />
            {busy && (
              <div className="mb-4">
                <Alert tone="warn">
                  Sending invitations… {busy.done} of {busy.total}
                </Alert>
              </div>
            )}
            {(error || loadError) && (
              <div className="mb-4">
                <Alert>{error || loadError}</Alert>
              </div>
            )}
            {rows === null ? (
              <div className="py-10 text-center">
                <Spinner />
              </div>
            ) : rows.length === 0 ? (
              <Empty>No athletes match these filters.</Empty>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th className="w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        className="size-4 accent-[var(--color-accent)]"
                        checked={allChecked}
                        onChange={() => setSelected(allChecked ? new Set() : new Set(allSelectable.map((r) => r.id)))}
                      />
                    </th>
                    <th>Athlete</th>
                    <th className="hidden md:table-cell">E-mail / phone</th>
                    <th>Account</th>
                    <th className="text-right">Invite</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const res = results[r.id]
                    const ok = canInvite(r)
                    return (
                      <tr key={r.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select ${r.first_name} ${r.last_name}`}
                            className="size-4 accent-[var(--color-accent)]"
                            disabled={!ok}
                            checked={selected.has(r.id)}
                            onChange={() =>
                              setSelected((s) => {
                                const n = new Set(s)
                                if (n.has(r.id)) n.delete(r.id)
                                else n.add(r.id)
                                return n
                              })
                            }
                          />
                        </td>
                        <td>
                          <AthleteLink uid={r.uid} name={`${r.first_name} ${r.last_name}`} />
                          <div className="font-mono text-[12px] text-muted">
                            {r.uid} · {ageGroupFor(r.dob)} {r.sex}
                          </div>
                        </td>
                        <td className="hidden text-[14px] md:table-cell">
                          <div className="flex items-center gap-2 text-ink-2">
                            <Mail className="size-3.5 text-muted" /> {r.contact?.email ?? <span className="text-muted">no e-mail</span>}
                          </div>
                          <div className="flex items-center gap-2 text-ink-2">
                            <MessageSquare className="size-3.5 text-muted" />
                            {r.contact?.phone ?? (r.contact?.guardian_phone ? `${r.contact.guardian_phone} (guardian)` : <span className="text-muted">no phone</span>)}
                          </div>
                        </td>
                        <td className="text-[14px]">
                          <Badge tone={r.status === 'active' ? 'good' : r.status === 'invited' ? 'warn' : 'neutral'}>
                            {r.status === 'registered' ? 'Not invited' : r.status[0]!.toUpperCase() + r.status.slice(1)}
                          </Badge>
                          {r.last_invite && <div className="mt-1 text-muted">sent {fmtDate(r.last_invite.sent_at.slice(0, 10), { day: 'numeric', month: 'short' })}</div>}
                          {res && <InviteOutcome r={res} />}
                        </td>
                        <td className="text-right">
                          {r.status === 'active' ? (
                            <span className="text-[14px] text-muted">—</span>
                          ) : (
                            <Button
                              variant="secondary"
                              className="!h-9 !px-4 text-[14px]"
                              disabled={!ok || !!busy}
                              title={ok ? undefined : 'Add an e-mail or phone number first'}
                              onClick={() => void inviteOne(r.id)}
                            >
                              {sendingOne === r.id ? 'Sending…' : r.status === 'invited' ? 'Resend' : 'Invite'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <CsvInvite
            onDone={(res) => {
              setResults((m) => {
                const n = { ...m }
                for (const r of res) if (r.athlete_id) n[r.athlete_id] = r
                return n
              })
              void reload()
            }}
          />
        </div>
      </div>
    </>
  )
}

function InviteOutcome({ r }: { r: InviteResult }) {
  return (
    <div className={cx('mt-1 flex items-center gap-1', r.ok ? 'text-good' : 'text-bad')} title={r.error}>
      {r.ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
      e-mail {r.email_status} · SMS {r.sms_status}
      {!r.ok && r.error ? ` · ${r.error}` : ''}
    </div>
  )
}

interface PlanRow {
  line: number
  uid: string
  athlete: Row | null
  changes: Partial<Contact>
  problems: string[]
}

/** Upload a CSV with athlete_uid (+ optional contact columns): update contacts, then invite. */
function CsvInvite({ onDone }: { onDone: (r: InviteResult[]) => void }) {
  const [file, setFile] = useState('')
  const [plan, setPlan] = useState<PlanRow[]>([])
  const [parseError, setParseError] = useState('')
  const [progress, setProgress] = useState('')
  const [summary, setSummary] = useState<{ updated: number; invited: number; failed: { uid: string; error: string }[] } | null>(null)

  async function onFile(f: File) {
    setParseError('')
    setSummary(null)
    setPlan([])
    try {
      const { rows, headers } = await parseCsv(f)
      if (!headers.includes('athlete_uid')) return setParseError('The file needs an athlete_uid column. Use "Export CSV" to get one with every athlete ID filled in.')
      const uids = [...new Set(rows.map((r) => (r.athlete_uid ?? '').toUpperCase()).filter(Boolean))]
      const found = new Map<string, Row>()
      for (let i = 0; i < uids.length; i += 200) {
        const { data } = await supabase
          .from('athletes')
          .select('*, athlete_contacts(email, phone, guardian_name, guardian_phone)')
          .in('uid', uids.slice(i, i + 200))
        for (const a of (data ?? []) as (Athlete & { athlete_contacts: Contact | Contact[] | null })[]) {
          const { athlete_contacts, ...rest } = a
          found.set(a.uid, { ...rest, contact: one(athlete_contacts), last_invite: null })
        }
      }
      const seen = new Set<string>()
      const emails = new Set<string>()
      setFile(f.name)
      setPlan(
        rows.map((r, i) => {
          const uid = (r.athlete_uid ?? '').toUpperCase()
          const athlete = found.get(uid) ?? null
          const problems: string[] = []
          const changes: Partial<Contact> = {}
          if (!uid) problems.push('athlete_uid missing')
          else if (!athlete) problems.push('no athlete with this ID')
          if (uid && seen.has(uid)) problems.push('repeated in file')
          seen.add(uid)
          if (athlete) {
            for (const k of CONTACT_KEYS) {
              if (!headers.includes(k)) continue
              const v = (r[k] ?? '').trim()
              const cur = athlete.contact?.[k] ?? ''
              if (v && v.toLowerCase() !== cur.toLowerCase()) changes[k] = k === 'email' ? v.toLowerCase() : v
            }
            if (changes.email && !EMAIL_RE.test(changes.email)) problems.push('e-mail not valid')
            if (changes.email && emails.has(changes.email)) problems.push('e-mail repeated in file')
            if (changes.email) emails.add(changes.email)
            if (athlete.status === 'active') problems.push('account already active')
            else if (!canInvite({ status: athlete.status, contact: { ...(athlete.contact ?? ({} as Contact)), ...changes } }))
              problems.push('no e-mail or phone to send to')
          }
          return { line: i + 2, uid, athlete, changes, problems }
        }),
      )
    } catch (e) {
      setParseError(errorText(e))
    }
  }

  const ready = plan.filter((p) => !p.problems.length)

  async function run() {
    const failed: { uid: string; error: string }[] = []
    const toInvite: string[] = []
    let updated = 0
    let n = 0
    for (const p of ready) {
      n++
      setProgress(`Saving contact details… ${n} of ${ready.length}`)
      if (Object.keys(p.changes).length) {
        const { error } = await supabase
          .from('athlete_contacts')
          .upsert({ athlete_id: p.athlete!.id, ...p.changes, updated_at: new Date().toISOString() }, { onConflict: 'athlete_id' })
        if (error) {
          failed.push({ uid: p.uid, error: /athlete_contacts_email_uq|duplicate/i.test(error.message) ? 'e-mail already used by another athlete' : errorText(error) })
          continue
        }
        updated++
      }
      toInvite.push(p.athlete!.id)
    }
    let res: InviteResult[] = []
    try {
      res = await inviteMany(toInvite, (_c, done) => setProgress(`Sending invitations… ${done} of ${toInvite.length}`))
    } catch (e) {
      failed.push({ uid: '', error: errorText(e) })
    }
    for (const r of res) if (!r.ok) failed.push({ uid: r.uid ?? '', error: r.error ?? `e-mail ${r.email_status}, SMS ${r.sms_status}` })
    setProgress('')
    setSummary({ updated, invited: res.filter((r) => r.ok).length, failed })
    setPlan([])
    onDone(res)
  }

  return (
    <Card>
      <CardHeader title="Invite from a CSV" subtitle="Upload the exported list (or any CSV with an athlete_uid column). E-mail and phone columns, if filled in, are saved first." />
      <FileDrop onFile={onFile} label="Drop the athletes CSV here" />
      {parseError && (
        <div className="mt-4">
          <Alert>{parseError}</Alert>
        </div>
      )}
      {plan.length > 0 && (
        <div className="mt-5 space-y-3">
          <p className="text-[15px]">
            <strong>{file}</strong>: {ready.length} ready
            {ready.filter((p) => Object.keys(p.changes).length).length > 0 && ` (${ready.filter((p) => Object.keys(p.changes).length).length} with new contact details)`}
            {plan.length - ready.length > 0 && <span className="text-bad"> · {plan.length - ready.length} skipped</span>}
          </p>
          <ul className="max-h-72 space-y-1.5 overflow-y-auto text-[14px]">
            {plan.map((p) => (
              <li key={p.line} className={cx('rounded-xl px-3 py-2', p.problems.length ? 'bg-bad-soft/50' : 'bg-sunken/60')}>
                <div className="flex justify-between gap-2">
                  <span className="truncate">{p.athlete ? `${p.athlete.first_name} ${p.athlete.last_name}` : `Row ${p.line}`}</span>
                  <span className="font-mono text-[12px] text-muted">{p.uid}</span>
                </div>
                {p.problems.length > 0 ? (
                  <div className="text-bad">{p.problems.join('; ')}</div>
                ) : (
                  Object.keys(p.changes).length > 0 && (
                    <div className="text-muted">
                      new {Object.entries(p.changes).map(([k, v]) => `${k.replace('_', ' ')}: ${v}`).join(', ')}
                    </div>
                  )
                )}
              </li>
            ))}
          </ul>
          <Button variant="accent" className="w-full" disabled={!ready.length || !!progress} onClick={() => void run()}>
            <Upload className="size-4" /> {progress || `Save and invite ${ready.length} athlete${ready.length === 1 ? '' : 's'}`}
          </Button>
        </div>
      )}
      {summary && (
        <div className="mt-4 space-y-2">
          <Alert tone="good">
            {summary.invited} invitation{summary.invited === 1 ? '' : 's'} sent
            {summary.updated ? ` · contact details updated for ${summary.updated}` : ''}.
          </Alert>
          {summary.failed.length > 0 && (
            <Alert>
              <ul className="list-disc pl-5">
                {summary.failed.map((f, i) => (
                  <li key={i}>
                    {f.uid && `${f.uid}: `}
                    {f.error}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
        </div>
      )}
    </Card>
  )
}
