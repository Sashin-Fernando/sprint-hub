import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Mail, Phone, Send } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase, errorText } from '../lib/supabase'
import { useOrganisations, useRecords } from '../lib/data'
import { EVENTS, PLATFORM_LABEL, type Athlete, type EventCode, type Result } from '../lib/types'
import { ageGroupFor, ageOn, currentSeason, findRecord, fmtDate, fmtTime, fmtWind } from '../lib/format'
import { Alert, Badge, Button, Card, CardHeader, Empty, IdChip, Segmented, Spinner, Table } from '../components/ui'
import { ProgressChart } from '../components/ProgressChart'
import { RecordBars } from '../components/RecordCompare'
import { sendInvitations } from '../lib/invite'

type ResultRow = Result & { competitions: { name: string; level: string } | null }
interface Contact { email: string | null; phone: string | null; guardian_name: string | null; guardian_phone: string | null }
interface RankRow { platform: 'school' | 'club'; event: EventCode; age_group: string; rank: number; entrants: number; best_s: number }

const isLegal = (r: Result) => r.status === 'OK' && r.time_s !== null && (r.event === '400m' || r.wind === null || r.wind <= 2)

export default function AthleteProfile({ athleteId }: { athleteId?: string }) {
  const { uid } = useParams()
  const { hasRole } = useAuth()
  const { byId } = useOrganisations()
  const { records } = useRecords()
  const [athlete, setAthlete] = useState<Athlete | null>(null)
  const [results, setResults] = useState<ResultRow[]>([])
  const [contact, setContact] = useState<Contact | null>(null)
  const [ranks, setRanks] = useState<RankRow[]>([])
  const [notFound, setNotFound] = useState(false)
  const [event, setEvent] = useState<EventCode | null>(null)
  const [inviteMsg, setInviteMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const isStaff = hasRole('admin', 'data_officer')

  useEffect(() => {
    void (async () => {
      setNotFound(false)
      let q = supabase.from('athletes').select('*')
      q = athleteId ? q.eq('id', athleteId) : q.eq('uid', (uid ?? '').toUpperCase())
      const { data } = await q.maybeSingle()
      if (!data) return setNotFound(true)
      const a = data as Athlete
      setAthlete(a)
      const [res, con, rk] = await Promise.all([
        supabase.from('results').select('*, competitions(name, level)').eq('athlete_id', a.id).order('race_date', { ascending: false }),
        supabase.from('athlete_contacts').select('email, phone, guardian_name, guardian_phone').eq('athlete_id', a.id).maybeSingle(),
        supabase.rpc('athlete_ranks', { p_athlete: a.id, p_season: currentSeason() }),
      ])
      const rows = (res.data as ResultRow[]) ?? []
      setResults(rows)
      setContact((con.data as Contact) ?? null)
      setRanks((rk.data as RankRow[]) ?? [])
      const counts = EVENTS.map((e) => [e, rows.filter((r) => r.event === e && isLegal(r)).length] as const)
      const first = a.primary_event && counts.find(([e]) => e === a.primary_event)?.[1] ? a.primary_event : counts.sort((x, y) => y[1] - x[1])[0]?.[0]
      setEvent(first ?? '100m')
    })()
  }, [uid, athleteId])

  const pbs = useMemo(() => {
    const out: Partial<Record<EventCode, { pb: ResultRow; sb?: ResultRow; races: number }>> = {}
    for (const e of EVENTS) {
      const legal = results.filter((r) => r.event === e && isLegal(r))
      if (!legal.length) continue
      const pb = legal.reduce((a, b) => (b.time_s! < a.time_s! ? b : a))
      const season = legal.filter((r) => r.race_date.startsWith(String(currentSeason())))
      const sb = season.length ? season.reduce((a, b) => (b.time_s! < a.time_s! ? b : a)) : undefined
      out[e] = { pb, sb, races: legal.length }
    }
    return out
  }, [results])

  if (notFound) return <Empty>No athlete with ID {uid}.</Empty>
  if (!athlete || !event)
    return (
      <div className="py-20 text-center">
        <Spinner />
      </div>
    )

  const school = athlete.school_id ? byId.get(athlete.school_id) : undefined
  const club = athlete.club_id ? byId.get(athlete.club_id) : undefined
  const group = ageGroupFor(athlete.dob)
  const chartPoints = results
    .filter((r) => r.event === event && isLegal(r))
    .map((r) => ({ date: r.race_date, time: Number(r.time_s), competition: r.competitions?.name ?? '', wind: r.wind }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const sel = pbs[event]
  const sl = findRecord(records, 'sri_lanka', event, athlete.sex)
  const oly = findRecord(records, 'olympic', event, athlete.sex)

  async function resend() {
    setInviteMsg(null)
    try {
      const out = await sendInvitations([athlete!.id])
      const r = out[0]
      setInviteMsg({ tone: r?.ok ? 'good' : 'bad', text: r ? `E-mail: ${r.email_status} · SMS: ${r.sms_status}${r.error ? ` · ${r.error}` : ''}` : 'No response' })
    } catch (e) {
      setInviteMsg({ tone: 'bad', text: errorText(e) })
    }
  }

  return (
    <>
      <Card className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <IdChip uid={athlete.uid} />
              <Badge tone="accent">{group === 'OPEN' ? 'Over 19' : group}</Badge>
              <Badge>{athlete.sex === 'F' ? 'Female' : 'Male'}</Badge>
              <Badge tone={athlete.status === 'active' ? 'good' : athlete.status === 'invited' ? 'warn' : 'neutral'}>
                {athlete.status === 'active' ? 'Account active' : athlete.status === 'invited' ? 'Invited' : 'Not invited yet'}
              </Badge>
            </div>
            <h1 className="display mt-5 text-5xl md:text-[64px]">
              {athlete.first_name} {athlete.last_name}
            </h1>
            <p className="mt-4 text-[17px] text-ink-2">
              Sprints{athlete.primary_event ? ` · main event ${athlete.primary_event}` : ''} · born {fmtDate(athlete.dob)} (age {ageOn(athlete.dob)})
            </p>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
              {school && (
                <span>
                  <span className="text-muted">School </span>
                  <Link className="hover:text-accent hover:underline" to={`/organisations/${school.code}`}>
                    {school.name}
                  </Link>
                </span>
              )}
              {club && (
                <span>
                  <span className="text-muted">Club </span>
                  <Link className="hover:text-accent hover:underline" to={`/organisations/${club.code}`}>
                    {club.name}
                  </Link>
                </span>
              )}
              {(school?.district || club?.district) && (
                <span>
                  <span className="text-muted">District </span>
                  {school?.district ?? club?.district}
                </span>
              )}
            </div>
          </div>
          {contact && (
            <div className="min-w-64 rounded-[22px] bg-sunken/70 p-5 text-[15px]">
              <p className="mb-2 text-sm text-muted">Contact (visible to staff, coaches and the athlete)</p>
              {contact.email && (
                <p className="flex items-center gap-2">
                  <Mail className="size-4 text-muted" /> {contact.email}
                </p>
              )}
              {contact.phone && (
                <p className="mt-1 flex items-center gap-2">
                  <Phone className="size-4 text-muted" /> {contact.phone}
                </p>
              )}
              {contact.guardian_name && (
                <p className="mt-2 text-ink-2">
                  Guardian: {contact.guardian_name} {contact.guardian_phone && `· ${contact.guardian_phone}`}
                </p>
              )}
              {isStaff && athlete.status !== 'active' && (
                <Button variant="secondary" className="mt-4 h-9 px-4 text-sm" onClick={() => void resend()}>
                  <Send className="size-4" /> {athlete.status === 'invited' ? 'Resend invitation' : 'Send invitation'}
                </Button>
              )}
            </div>
          )}
        </div>
        {inviteMsg && (
          <div className="mt-4">
            <Alert tone={inviteMsg.tone}>{inviteMsg.text}</Alert>
          </div>
        )}
      </Card>

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {EVENTS.map((e) => {
          const p = pbs[e]
          const r = findRecord(records, 'sri_lanka', e, athlete.sex)
          return (
            <button key={e} onClick={() => p && setEvent(e)} disabled={!p} className={`rounded-[24px] p-5 text-left transition ${event === e ? 'bg-surface ring-2 ring-accent' : 'bg-surface'} disabled:opacity-60`}>
              <div className="flex items-center justify-between text-[15px] text-ink-2">
                <span className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-accent" /> {e} personal best
                </span>
                {p && <span className="text-sm text-muted">{p.races} races</span>}
              </div>
              <div className="display tabular mt-4 text-[44px]">{p ? fmtTime(p.pb.time_s) : '—'}</div>
              <div className="mt-2 text-sm text-muted">
                {p ? (
                  <>
                    {fmtDate(p.pb.race_date)} · SB {p.sb ? fmtTime(p.sb.time_s) : '—'}
                    {r && ` · ${((r.mark_s / Number(p.pb.time_s)) * 100).toFixed(1)}% of SL record`}
                  </>
                ) : (
                  'No legal time yet'
                )}
              </div>
            </button>
          )
        })}
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader
            title={`${event} progression`}
            subtitle="Every legal time, oldest to newest. Hover a point for the race."
            action={<Segmented<EventCode> size="sm" value={event} onChange={setEvent} options={EVENTS.filter((e) => pbs[e]).map((e) => ({ value: e, label: e }))} />}
          />
          {chartPoints.length ? <ProgressChart points={chartPoints} /> : <Empty>No legal {event} times yet.</Empty>}
        </Card>
        <div className="space-y-6">
          <Card>
            <p className="text-[15px] text-ink-2">{event} best against the records</p>
            <p className="mb-4 mt-1 text-sm text-muted">Bar = share of record speed (record ÷ personal best)</p>
            {sel ? <RecordBars time={Number(sel.pb.time_s)} sl={sl} oly={oly} sex={athlete.sex} /> : <p className="text-muted">No time yet.</p>}
          </Card>
          <Card>
            <p className="mb-3 text-[15px] text-ink-2">{currentSeason()} leaderboard places</p>
            {ranks.length ? (
              <ul className="space-y-2">
                {ranks.map((r) => (
                  <li key={`${r.platform}-${r.event}-${r.age_group}`}>
                    <Link
                      to={`/leaderboards?platform=${r.platform}&event=${r.event}&sex=${athlete.sex}&age=${r.age_group}&season=${currentSeason()}`}
                      className="flex items-center justify-between rounded-2xl bg-sunken/60 px-4 py-2.5 hover:bg-sunken"
                    >
                      <span>
                        {r.age_group} {PLATFORM_LABEL[r.platform].toLowerCase()} {r.event}
                      </span>
                      <span className="font-mono">
                        #{r.rank} <span className="text-muted">of {r.entrants}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Not on a leaderboard this season yet.</p>
            )}
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader title="All results" subtitle={`${results.length} race${results.length === 1 ? '' : 's'} on record`} />
        {results.length === 0 ? (
          <Empty>No results yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Competition</th>
                <th>Event</th>
                <th className="hidden sm:table-cell">Round</th>
                <th className="text-right">Time</th>
                <th className="hidden text-right sm:table-cell">Wind</th>
                <th className="hidden text-right md:table-cell">Place</th>
                <th className="hidden md:table-cell">Group</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => {
                const isPb = pbs[r.event]?.pb.id === r.id
                return (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-ink-2">{fmtDate(r.race_date)}</td>
                    <td>
                      <Link to={`/competitions/${r.competition_id}`} className="hover:text-accent hover:underline">
                        {r.competitions?.name}
                      </Link>
                    </td>
                    <td>{r.event}</td>
                    <td className="hidden text-ink-2 sm:table-cell">{r.round}</td>
                    <td className="tabular text-right font-mono">
                      {r.status === 'OK' ? fmtTime(r.time_s) : <Badge tone="bad">{r.status}</Badge>}
                      {isPb && <span className="ml-2"><Badge tone="accent">PB</Badge></span>}
                      {r.status === 'OK' && !isLegal(r) && <span className="ml-2"><Badge tone="warn">w</Badge></span>}
                    </td>
                    <td className="tabular hidden text-right font-mono text-[13px] text-muted sm:table-cell">{fmtWind(r.wind)}</td>
                    <td className="tabular hidden text-right md:table-cell">{r.place ?? ''}</td>
                    <td className="hidden md:table-cell">
                      {r.age_group} · {PLATFORM_LABEL[r.platform].slice(0, -1)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
        <p className="mt-4 text-sm text-muted">"w" = wind-assisted (over +2.0 m/s): shown, but not counted for bests or leaderboards.</p>
      </Card>
    </>
  )
}
