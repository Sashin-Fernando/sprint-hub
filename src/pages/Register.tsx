import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CheckCircle2, Download, Mail, MessageSquare, XCircle } from 'lucide-react'
import { supabase, errorText } from '../lib/supabase'
import { useOrganisations } from '../lib/data'
import { parseCsv, downloadCsv, type CsvRow } from '../lib/csv'
import { inviteMany, type InviteResult } from '../lib/invite'
import { EVENTS } from '../lib/types'
import { fmtDate } from '../lib/format'
import { Alert, Badge, Button, Card, CardHeader, Field, IdChip, Input, PageHeader, Select, Table, cx } from '../components/ui'
import { FileDrop } from '../components/FileDrop'

interface Created { row: number; id: string; uid: string; name: string; email: string | null; phone: string | null }
interface RowError { row: number; error: string }
interface Batch { id: string; filename: string | null; rows_total: number; rows_ok: number; rows_failed: number; created_at: string }

const REQUIRED = ['first_name', 'last_name', 'dob', 'sex'] as const

/** Accept 2012-05-14, 14/05/2012, 14-05-2012, 14.05.2012 */
function normaliseDob(v: string): string | null {
  const s = v.trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s)
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
  return null
}

export default function Register() {
  const { orgs } = useOrganisations()
  const codes = useMemo(() => new Map(orgs.map((o) => [o.code, o])), [orgs])
  const [file, setFile] = useState<string>('')
  const [rows, setRows] = useState<CsvRow[]>([])
  const [parseError, setParseError] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<Created[]>([])
  const [serverErrors, setServerErrors] = useState<RowError[]>([])
  const [invites, setInvites] = useState<Record<string, InviteResult>>({})
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [batches, setBatches] = useState<Batch[]>([])
  // A school or club can send one list for all its athletes: these fill in empty school_code / club_code cells.
  const [fileSchool, setFileSchool] = useState('')
  const [fileClub, setFileClub] = useState('')
  const [autoInvite, setAutoInvite] = useState(true)

  const loadBatches = async () => {
    const { data } = await supabase.from('import_batches').select('*').eq('kind', 'athletes').order('created_at', { ascending: false }).limit(6)
    setBatches((data as Batch[]) ?? [])
  }
  useEffect(() => {
    void loadBatches()
  }, [])

  // Client-side check, so the officer sees problems before anything is saved.
  const checked = useMemo(() => {
    const seen = new Set<string>()
    return rows.map((raw) => {
      const r: CsvRow = { ...raw, school_code: raw.school_code || fileSchool, club_code: raw.club_code || fileClub }
      const problems: string[] = []
      for (const k of REQUIRED) if (!r[k]) problems.push(`${k} missing`)
      const dob = r.dob ? normaliseDob(r.dob) : null
      if (r.dob && !dob) problems.push('dob not a date')
      if (dob) {
        const y = Number(dob.slice(0, 4))
        const age = new Date().getFullYear() - y
        if (age < 8 || age > 19) problems.push(`age ${age} is outside U12–U19`)
      }
      if (r.sex && !/^[fm]/i.test(r.sex)) problems.push('sex must be F or M')
      const email = r.email?.toLowerCase()
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) problems.push('e-mail not valid')
      if (email && seen.has(email)) problems.push('e-mail repeated in file')
      if (email) seen.add(email)
      if (!email && !r.phone) problems.push('needs e-mail or phone for the invitation')
      if (r.school_code && codes.get(r.school_code.toUpperCase())?.type !== 'school') problems.push(`school ${r.school_code} unknown`)
      if (r.club_code && codes.get(r.club_code.toUpperCase())?.type !== 'club') problems.push(`club ${r.club_code} unknown`)
      if (r.primary_event && !EVENTS.includes(r.primary_event.toLowerCase().replace(/\s/g, '') as never)) problems.push('event must be 100m/200m/400m')
      return { row: r, dob, problems }
    })
  }, [rows, codes, fileSchool, fileClub])

  const valid = checked.filter((c) => !c.problems.length)

  async function onFile(f: File) {
    setParseError('')
    setCreated([])
    setServerErrors([])
    setInvites({})
    try {
      const { rows, headers } = await parseCsv(f)
      const missing = REQUIRED.filter((k) => !headers.includes(k))
      if (missing.length) {
        setRows([])
        return setParseError(`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Download the template to see the expected columns.`)
      }
      setFile(f.name)
      setRows(rows)
    } catch (e) {
      setParseError(errorText(e))
    }
  }

  async function register(payload: Record<string, string | null>[], filename: string | null) {
    setBusy(true)
    const { data, error } = await supabase.rpc('register_athletes', { p_rows: payload, p_filename: filename })
    setBusy(false)
    if (error) {
      setServerErrors([{ row: 0, error: errorText(error) }])
      return [] as Created[]
    }
    const res = data as { created: Created[]; errors: RowError[] }
    setCreated((c) => [...c, ...res.created])
    setServerErrors(res.errors)
    void loadBatches()
    if (autoInvite && res.created.length) void invite(res.created)
    return res.created
  }

  async function registerFile() {
    const payload = valid.map(({ row, dob }) => ({ ...row, dob }))
    const done = await register(payload, file)
    if (done.length) setRows([])
  }

  async function invite(list: Created[]) {
    const ids = list.filter((c) => c.email || c.phone).map((c) => c.id)
    if (!ids.length) return
    setInviting(true)
    setInviteError('')
    try {
      await inviteMany(ids, (out) =>
        setInvites((m) => {
          const n = { ...m }
          for (const r of out) if (r.athlete_id) n[r.athlete_id] = r
          return n
        }),
      )
    } catch (e) {
      setInviteError(errorText(e))
    }
    setInviting(false)
  }

  return (
    <>
      <PageHeader
        eyebrow="Athletes"
        title="Register athletes"
        description="Upload a CSV of new athletes. Each one gets a permanent athlete ID, then an invitation by e-mail and SMS with that ID and a link to set a password."
        action={
          <a href="/templates/athletes_template.csv" download className="inline-flex h-11 items-center gap-2 rounded-full bg-surface px-5 text-[15px] hover:bg-sunken">
            <Download className="size-4" /> CSV template
          </a>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="1. Upload the CSV" subtitle="Columns: first_name, last_name, dob, sex, email, phone, guardian_name, guardian_phone, school_code, club_code, primary_event" />
            <div className="mb-4 grid gap-3 md:grid-cols-2">
              <Field label="School for this file" hint="Used for rows with no school_code">
                <Select value={fileSchool} onChange={(e) => setFileSchool(e.target.value)}>
                  <option value="">None / from the file</option>
                  {orgs.filter((o) => o.type === 'school').map((o) => (
                    <option key={o.id} value={o.code}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Club for this file" hint="Used for rows with no club_code">
                <Select value={fileClub} onChange={(e) => setFileClub(e.target.value)}>
                  <option value="">None / from the file</option>
                  {orgs.filter((o) => o.type === 'club').map((o) => (
                    <option key={o.id} value={o.code}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <label className="mb-4 flex items-center gap-2 text-[15px]">
              <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={autoInvite} onChange={(e) => setAutoInvite(e.target.checked)} />
              Send invitations (e-mail and SMS) as soon as athletes are registered
            </label>
            <FileDrop onFile={onFile} />
            {parseError && (
              <div className="mt-4">
                <Alert>{parseError}</Alert>
              </div>
            )}
          </Card>

          {rows.length > 0 && (
            <Card>
              <CardHeader
                title={`2. Check ${rows.length} rows from ${file}`}
                subtitle={`${valid.length} ready · ${rows.length - valid.length} need fixing (they will be skipped)`}
                action={
                  <Button onClick={() => void registerFile()} disabled={busy || !valid.length}>
                    {busy ? 'Registering…' : `Register ${valid.length} athlete${valid.length === 1 ? '' : 's'}`}
                  </Button>
                }
              />
              <Table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Name</th>
                    <th>Born</th>
                    <th>Sex</th>
                    <th className="hidden md:table-cell">E-mail / phone</th>
                    <th className="hidden lg:table-cell">School / club</th>
                    <th>Check</th>
                  </tr>
                </thead>
                <tbody>
                  {checked.map(({ row, dob, problems }, i) => (
                    <tr key={i} className={cx(problems.length > 0 && '[&>td]:bg-bad-soft/40')}>
                      <td className="text-muted">{i + 1}</td>
                      <td>
                        {row.first_name} {row.last_name}
                      </td>
                      <td className="whitespace-nowrap">{dob ? fmtDate(dob) : row.dob}</td>
                      <td>{row.sex?.toUpperCase().slice(0, 1)}</td>
                      <td className="hidden text-[14px] text-ink-2 md:table-cell">
                        {row.email}
                        <div className="text-muted">{row.phone}</div>
                      </td>
                      <td className="hidden text-[14px] text-ink-2 lg:table-cell">
                        {row.school_code && codes.get(row.school_code.toUpperCase())?.name}
                        <div className="text-muted">{row.club_code && codes.get(row.club_code.toUpperCase())?.name}</div>
                      </td>
                      <td className="text-[14px]">{problems.length ? <span className="text-bad">{problems.join('; ')}</span> : <Badge tone="good">Ready</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}

          {serverErrors.length > 0 && (
            <Alert>
              <p className="font-medium">{serverErrors.length} row(s) were not registered:</p>
              <ul className="mt-1 list-disc pl-5">
                {serverErrors.map((e) => (
                  <li key={e.row + e.error}>
                    {e.row ? `Row ${e.row}: ` : ''}
                    {e.error}
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          {created.length > 0 && (
            <Card>
              <CardHeader
                title={`3. ${created.length} athlete${created.length === 1 ? '' : 's'} registered`}
                subtitle={autoInvite ? 'Invitations go out automatically. Use the button to retry any that failed.' : 'Send each one an e-mail invitation and an SMS with their athlete ID.'}
                action={
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => downloadCsv('registered_athletes.csv', created.map((c) => ({ athlete_uid: c.uid, name: c.name, email: c.email ?? '', phone: c.phone ?? '' })))}>
                      <Download className="size-4" /> IDs as CSV
                    </Button>
                    <Button variant="accent" disabled={inviting} onClick={() => void invite(created.filter((c) => !invites[c.id]?.ok))}>
                      <Mail className="size-4" /> {inviting ? 'Sending…' : 'Send invitations'}
                    </Button>
                  </div>
                }
              />
              {inviteError && (
                <div className="mb-4">
                  <Alert>{inviteError}</Alert>
                </div>
              )}
              <Table>
                <thead>
                  <tr>
                    <th>Athlete ID</th>
                    <th>Name</th>
                    <th>E-mail</th>
                    <th>SMS</th>
                  </tr>
                </thead>
                <tbody>
                  {created.map((c) => {
                    const inv = invites[c.id]
                    return (
                      <tr key={c.id}>
                        <td>
                          <IdChip uid={c.uid} />
                        </td>
                        <td>{c.name}</td>
                        <td className="text-[14px]">
                          <StatusLine icon={<Mail className="size-4" />} text={c.email ?? 'no e-mail'} status={inv?.email_status} />
                        </td>
                        <td className="text-[14px]">
                          <StatusLine icon={<MessageSquare className="size-4" />} text={c.phone ?? 'no phone'} status={inv?.sms_status} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </Table>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <SingleAthlete onCreate={(row) => register([row], null)} />
          <Card>
            <CardHeader title="Recent uploads" />
            {batches.length === 0 ? (
              <p className="text-sm text-muted">No uploads yet.</p>
            ) : (
              <ul className="space-y-2">
                {batches.map((b) => (
                  <li key={b.id} className="rounded-2xl bg-sunken/60 px-4 py-3 text-[14px]">
                    <div className="flex justify-between">
                      <span className="truncate">{b.filename ?? 'Single entry'}</span>
                      <span className="text-muted">{fmtDate(b.created_at.slice(0, 10), { day: 'numeric', month: 'short' })}</span>
                    </div>
                    <div className="text-muted">
                      {b.rows_ok} registered{b.rows_failed ? ` · ${b.rows_failed} rejected` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

function StatusLine({ icon, text, status }: { icon: React.ReactNode; text: string; status?: string }) {
  const ok = status === 'sent'
  const bad = status && status !== 'sent' && status !== 'skipped'
  return (
    <span className="flex items-center gap-2">
      <span className="text-muted">{icon}</span>
      <span className="text-ink-2">{text}</span>
      {status && (ok ? <CheckCircle2 className="size-4 text-good" aria-label="sent" /> : bad ? <span className="flex items-center gap-1 text-bad"><XCircle className="size-4" />{status}</span> : <span className="text-muted">{status}</span>)}
    </span>
  )
}

function SingleAthlete({ onCreate }: { onCreate: (row: Record<string, string | null>) => Promise<Created[]> }) {
  const { orgs } = useOrganisations()
  const empty = { first_name: '', last_name: '', dob: '', sex: 'F', email: '', phone: '', school_code: '', club_code: '', primary_event: '100m' }
  const [f, setF] = useState(empty)
  const [msg, setMsg] = useState('')
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const out = await onCreate(f)
    if (out[0]) {
      setMsg(`Registered ${out[0].name} as ${out[0].uid}.`)
      setF(empty)
    } else setMsg('')
  }

  return (
    <Card>
      <CardHeader title="Add one athlete" subtitle="Same checks as the CSV upload" />
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input required value={f.first_name} onChange={set('first_name')} />
          </Field>
          <Field label="Last name">
            <Input required value={f.last_name} onChange={set('last_name')} />
          </Field>
          <Field label="Date of birth">
            <Input required type="date" value={f.dob} onChange={set('dob')} />
          </Field>
          <Field label="Sex">
            <Select value={f.sex} onChange={set('sex')}>
              <option value="F">Female</option>
              <option value="M">Male</option>
            </Select>
          </Field>
        </div>
        <Field label="E-mail">
          <Input type="email" value={f.email} onChange={set('email')} />
        </Field>
        <Field label="Mobile" hint="With country code, e.g. +94771234567">
          <Input value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label="School">
          <Select value={f.school_code} onChange={set('school_code')}>
            <option value="">None</option>
            {orgs.filter((o) => o.type === 'school').map((o) => (
              <option key={o.id} value={o.code}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Club">
          <Select value={f.club_code} onChange={set('club_code')}>
            <option value="">None</option>
            {orgs.filter((o) => o.type === 'club').map((o) => (
              <option key={o.id} value={o.code}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Main event">
          <Select value={f.primary_event} onChange={set('primary_event')}>
            {EVENTS.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </Select>
        </Field>
        {msg && <Alert tone="good">{msg}</Alert>}
        <Button type="submit" className="w-full">
          Register athlete
        </Button>
      </form>
    </Card>
  )
}
