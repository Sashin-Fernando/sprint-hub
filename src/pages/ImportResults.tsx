import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Download } from 'lucide-react'
import { supabase, errorText } from '../lib/supabase'
import { parseCsv, type CsvRow } from '../lib/csv'
import { EVENTS, PLATFORM_LABEL, type Competition, type EventCode, type Platform } from '../lib/types'
import { ageGroupFor, fmtDate, fmtTime, parseTime } from '../lib/format'
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Table, cx } from '../components/ui'
import { FileDrop } from '../components/FileDrop'

interface MatchedAthlete { id: string; uid: string; first_name: string; last_name: string; dob: string; sex: 'F' | 'M' }

export default function ImportResults() {
  const [params] = useSearchParams()
  const [comps, setComps] = useState<Competition[]>([])
  const [compId, setCompId] = useState(params.get('competition') ?? '')
  const [showNew, setShowNew] = useState(false)
  const [file, setFile] = useState('')
  const [rows, setRows] = useState<CsvRow[]>([])
  const [athletes, setAthletes] = useState<Map<string, MatchedAthlete>>(new Map())
  const [parseError, setParseError] = useState('')
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState<{ imported: number; errors: { row: number; uid: string; error: string }[] } | null>(null)

  const loadComps = async () => {
    const { data } = await supabase.from('competitions').select('*').order('start_date', { ascending: false })
    setComps((data as Competition[]) ?? [])
  }
  useEffect(() => {
    void loadComps()
  }, [])

  const comp = comps.find((c) => c.id === compId)

  async function onFile(f: File) {
    setParseError('')
    setSummary(null)
    try {
      const { rows, headers } = await parseCsv(f)
      const missing = ['athlete_uid', 'event'].filter((k) => !headers.includes(k))
      if (missing.length) return setParseError(`Missing column: ${missing.join(', ')}. Download the template to see the expected columns.`)
      // look up every athlete ID in the file
      const uids = [...new Set(rows.map((r) => (r.athlete_uid ?? '').toUpperCase()).filter(Boolean))]
      const found = new Map<string, MatchedAthlete>()
      for (let i = 0; i < uids.length; i += 200) {
        const { data } = await supabase.from('athletes').select('id, uid, first_name, last_name, dob, sex').in('uid', uids.slice(i, i + 200))
        for (const a of (data as MatchedAthlete[]) ?? []) found.set(a.uid, a)
      }
      setAthletes(found)
      setRows(rows)
      setFile(f.name)
    } catch (e) {
      setParseError(errorText(e))
    }
  }

  const checked = useMemo(() => {
    const seen = new Set<string>()
    return rows.map((r) => {
      const uid = (r.athlete_uid ?? '').toUpperCase()
      const a = athletes.get(uid)
      const event = (r.event ?? '').toLowerCase().replace(/\s/g, '') as EventCode
      const status = (r.status || 'OK').toUpperCase()
      const time = parseTime(r.time ?? '')
      const wind = r.wind ? Number(r.wind.replace('+', '')) : null
      const problems: string[] = []
      const notes: string[] = []
      if (!a) problems.push(uid ? `no athlete ${uid}` : 'athlete_uid missing')
      if (!EVENTS.includes(event)) problems.push('event must be 100m/200m/400m')
      if (!['OK', 'DNF', 'DNS', 'DQ'].includes(status)) problems.push('status must be OK, DNF, DNS or DQ')
      if (status === 'OK' && time === null) problems.push('time missing or not valid')
      if (r.wind && Number.isNaN(wind)) problems.push('wind not a number')
      const key = `${uid}|${event}|${(r.round || 'final').toLowerCase()}`
      if (seen.has(key)) problems.push('repeated in file')
      seen.add(key)
      if (wind !== null && wind > 2 && event !== '400m') notes.push('wind-assisted: kept, not ranked')
      const group = a && comp ? ageGroupFor(a.dob, Number(comp.start_date.slice(0, 4))) : null
      if (group === 'OPEN') notes.push('over 19: no youth board')
      return { r, uid, a, event, status, time, wind, group, problems, notes }
    })
  }, [rows, athletes, comp])

  const valid = checked.filter((c) => !c.problems.length)

  async function doImport() {
    if (!compId) return
    setBusy(true)
    const payload = valid.map((c) => ({
      athlete_uid: c.uid,
      event: c.event,
      time: c.r.time ?? '',
      wind: c.wind === null ? '' : String(c.wind),
      place: c.r.place ?? '',
      round: c.r.round ?? '',
      status: c.status,
    }))
    const { data, error } = await supabase.rpc('import_results', { p_competition: compId, p_rows: payload, p_filename: file })
    setBusy(false)
    if (error) return setParseError(errorText(error))
    const res = data as { imported: unknown[]; errors: { row: number; uid: string; error: string }[] }
    setSummary({ imported: res.imported.length, errors: res.errors })
    setRows([])
  }

  return (
    <>
      <PageHeader
        eyebrow="Competitions"
        title="Import results"
        description="Upload the results sheet from a meet. Each row is matched to an athlete by their athlete ID, the age group is worked out from the meet date, and every leaderboard updates straight away."
        action={
          <a href="/templates/results_template.csv" download className="inline-flex h-11 items-center gap-2 rounded-full bg-surface px-5 text-[15px] hover:bg-sunken">
            <Download className="size-4" /> CSV template
          </a>
        }
      />

      <div className="space-y-6">
        <Card>
          <CardHeader title="1. Choose the competition" action={<Button variant="secondary" onClick={() => setShowNew((s) => !s)}>{showNew ? 'Cancel' : 'New competition'}</Button>} />
          {showNew ? (
            <NewCompetition
              onCreated={async (id) => {
                await loadComps()
                setCompId(id)
                setShowNew(false)
              }}
            />
          ) : (
            <Select value={compId} onChange={(e) => setCompId(e.target.value)} className="max-w-2xl">
              <option value="">Choose a competition…</option>
              {comps.map((c) => (
                <option key={c.id} value={c.id}>
                  {fmtDate(c.start_date)} · {c.name} ({PLATFORM_LABEL[c.platform].slice(0, -1).toLowerCase()})
                </option>
              ))}
            </Select>
          )}
          {comp && (
            <p className="mt-3 text-sm text-muted">
              Results go on the <strong className="text-ink">{PLATFORM_LABEL[comp.platform].toLowerCase()}</strong> leaderboards, {comp.level} level, {comp.venue}.
            </p>
          )}
        </Card>

        <Card>
          <CardHeader title="2. Upload the results CSV" subtitle="Columns: athlete_uid, event, time, wind, place, round, status (OK, DNF, DNS, DQ). Times as 12.34 or 1:02.34." />
          {compId ? <FileDrop onFile={onFile} /> : <p className="text-muted">Choose a competition first.</p>}
          {parseError && (
            <div className="mt-4">
              <Alert>{parseError}</Alert>
            </div>
          )}
        </Card>

        {rows.length > 0 && (
          <Card>
            <CardHeader
              title={`3. Check ${rows.length} rows from ${file}`}
              subtitle={`${valid.length} matched and ready · ${rows.length - valid.length} with problems (skipped)`}
              action={
                <Button onClick={() => void doImport()} disabled={busy || !valid.length || !compId}>
                  {busy ? 'Importing…' : `Import ${valid.length} result${valid.length === 1 ? '' : 's'}`}
                </Button>
              }
            />
            <Table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Athlete ID</th>
                  <th>Matched athlete</th>
                  <th>Event</th>
                  <th className="text-right">Time</th>
                  <th className="hidden text-right sm:table-cell">Wind</th>
                  <th className="hidden md:table-cell">Board</th>
                  <th>Check</th>
                </tr>
              </thead>
              <tbody>
                {checked.map((c, i) => (
                  <tr key={i} className={cx(c.problems.length > 0 && '[&>td]:bg-bad-soft/40')}>
                    <td className="text-muted">{i + 1}</td>
                    <td className="font-mono text-[13px]">{c.uid}</td>
                    <td>{c.a ? `${c.a.first_name} ${c.a.last_name}` : <span className="text-bad">not found</span>}</td>
                    <td>{c.event}</td>
                    <td className="tabular text-right font-mono">{c.status === 'OK' ? fmtTime(c.time) : <Badge tone="bad">{c.status}</Badge>}</td>
                    <td className="tabular hidden text-right font-mono text-[13px] sm:table-cell">{c.wind ?? ''}</td>
                    <td className="hidden text-[14px] md:table-cell">
                      {c.group && comp && c.a && `${c.group} ${c.a.sex === 'F' ? 'girls' : 'boys'}`}
                    </td>
                    <td className="text-[14px]">
                      {c.problems.length ? (
                        <span className="text-bad">{c.problems.join('; ')}</span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-2">
                          <Badge tone="good">Ready</Badge>
                          {c.notes.map((n) => (
                            <Badge key={n} tone="warn">
                              {n}
                            </Badge>
                          ))}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        )}

        {summary && (
          <Card>
            <CardHeader title={`${summary.imported} result${summary.imported === 1 ? '' : 's'} imported`} subtitle="Leaderboards and athlete profiles are already up to date." />
            {summary.errors.length > 0 && (
              <Alert>
                <ul className="list-disc pl-5">
                  {summary.errors.map((e) => (
                    <li key={e.row}>
                      Row {e.row} ({e.uid}): {e.error}
                    </li>
                  ))}
                </ul>
              </Alert>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              <Link to={`/competitions/${compId}`} className="inline-flex h-11 items-center rounded-full bg-invert px-6 text-invert-ink">
                View competition results
              </Link>
              <Link to={`/leaderboards?platform=${comp?.platform ?? 'school'}&season=${comp?.start_date.slice(0, 4) ?? ''}`} className="inline-flex h-11 items-center rounded-full bg-sunken px-6">
                Open leaderboards
              </Link>
            </div>
          </Card>
        )}
      </div>
    </>
  )
}

export function NewCompetition({ onCreated }: { onCreated: (id: string) => void | Promise<void> }) {
  const [f, setF] = useState({ name: '', platform: 'school' as Platform, level: 'zonal', venue: '', start_date: new Date().toISOString().slice(0, 10) })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const { data, error } = await supabase.from('competitions').insert(f).select('id').single()
    if (error) return setError(errorText(error))
    await onCreated((data as { id: string }).id)
  }

  return (
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-3">
      <Field label="Name" className="md:col-span-2">
        <Input required value={f.name} onChange={set('name')} placeholder="e.g. Western Province Schools Meet 2027" />
      </Field>
      <Field label="Date">
        <Input required type="date" value={f.start_date} onChange={set('start_date')} />
      </Field>
      <Field label="Platform" hint="Decides which leaderboards the results go on">
        <Select value={f.platform} onChange={set('platform')}>
          <option value="school">School meet</option>
          <option value="club">Club meet</option>
        </Select>
      </Field>
      <Field label="Level">
        <Select value={f.level} onChange={set('level')}>
          {['school', 'zonal', 'district', 'provincial', 'national', 'open'].map((l) => (
            <option key={l} value={l}>
              {l[0]!.toUpperCase() + l.slice(1)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Venue">
        <Input value={f.venue} onChange={set('venue')} />
      </Field>
      {error && (
        <div className="md:col-span-3">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="md:col-span-3">
        <Button type="submit">Create competition</Button>
      </div>
    </form>
  )
}
