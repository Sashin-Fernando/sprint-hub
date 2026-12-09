import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useRecords } from '../lib/data'
import { EVENTS, type Athlete, type EventCode, type Organisation, type Result, type Sex } from '../lib/types'
import { ageGroupFor, findRecord, fmtTime } from '../lib/format'
import { AthleteLink, Badge, Card, CardHeader, Empty, PageHeader, Segmented, Spinner, Table } from '../components/ui'

type Pbs = Partial<Record<EventCode, number>>

export default function OrganisationDetail() {
  const { code } = useParams()
  const { records } = useRecords()
  const isStaff = useAuth().hasRole('admin', 'data_officer')
  const [org, setOrg] = useState<Organisation | null>(null)
  const [athletes, setAthletes] = useState<Athlete[]>([])
  const [pbs, setPbs] = useState<Map<string, Pbs>>(new Map())
  const [loaded, setLoaded] = useState(false)
  const [sex, setSex] = useState<Sex | 'all'>('all')

  useEffect(() => {
    void (async () => {
      setLoaded(false)
      const { data: o } = await supabase.from('organisations').select('*').eq('code', code!).maybeSingle()
      if (!o) return setLoaded(true)
      const organisation = o as Organisation
      setOrg(organisation)
      const col = organisation.type === 'club' ? 'club_id' : 'school_id'
      const { data: a } = await supabase.from('athletes').select('*').eq(col, organisation.id).order('last_name')
      const list = (a as Athlete[]) ?? []
      setAthletes(list)
      const map = new Map<string, Pbs>()
      const ids = list.map((x) => x.id)
      for (let i = 0; i < ids.length; i += 150) {
        const { data: r } = await supabase.from('results').select('athlete_id, event, time_s, wind').eq('status', 'OK').in('athlete_id', ids.slice(i, i + 150))
        for (const row of (r as Pick<Result, 'athlete_id' | 'event' | 'time_s' | 'wind'>[]) ?? []) {
          if (row.time_s === null || (row.event !== '400m' && row.wind !== null && row.wind > 2)) continue
          const cur = map.get(row.athlete_id) ?? {}
          if (cur[row.event] === undefined || row.time_s < cur[row.event]!) cur[row.event] = Number(row.time_s)
          map.set(row.athlete_id, cur)
        }
      }
      setPbs(map)
      setLoaded(true)
    })()
  }, [code])

  const bests = useMemo(() => {
    const out: { event: EventCode; sex: Sex; athlete: Athlete; time: number }[] = []
    for (const ev of EVENTS)
      for (const s of ['F', 'M'] as Sex[]) {
        let best: { athlete: Athlete; time: number } | null = null
        for (const a of athletes) {
          const t = pbs.get(a.id)?.[ev]
          if (a.sex === s && t !== undefined && (!best || t < best.time)) best = { athlete: a, time: t }
        }
        if (best) out.push({ event: ev, sex: s, ...best })
      }
    return out
  }, [athletes, pbs])

  if (!loaded)
    return (
      <div className="py-20 text-center">
        <Spinner />
      </div>
    )
  if (!org) return <Empty>No school or club with code {code}.</Empty>

  const list = athletes.filter((a) => sex === 'all' || a.sex === sex)

  return (
    <>
      <PageHeader
        eyebrow={`${org.type === 'club' ? 'Club' : 'School'} · ${org.code}`}
        title={org.name}
        description={`${[org.district, org.province].filter(Boolean).join(', ')} · ${athletes.length} registered athletes`}
        action={
          <div className="flex flex-wrap gap-2">
            {isStaff && (
              <Link to={`/invite?org=${org.id}`} className="inline-flex h-11 items-center rounded-full bg-invert px-5 text-invert-ink">
                Invite or export athletes
              </Link>
            )}
            <Link to={`/leaderboards?platform=${org.type}`} className="inline-flex h-11 items-center rounded-full bg-surface px-5 hover:bg-sunken">
              {org.type === 'club' ? 'Club' : 'School'} leaderboards
            </Link>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {bests.map((b) => {
          const sl = findRecord(records, 'sri_lanka', b.event, b.sex)
          return (
            <Card key={`${b.event}-${b.sex}`} className="!p-5">
              <p className="flex items-center gap-2 text-[15px] text-ink-2">
                <span className="size-2 rounded-full bg-accent" /> {org.type === 'club' ? 'Club' : 'School'} best · {b.event} {b.sex === 'F' ? 'girls' : 'boys'}
              </p>
              <p className="display tabular mt-3 text-[40px]">{fmtTime(b.time)}</p>
              <p className="mt-1 text-sm">
                <AthleteLink uid={b.athlete.uid} name={`${b.athlete.first_name} ${b.athlete.last_name}`} />
                {sl && <span className="text-muted"> · {((sl.mark_s / b.time) * 100).toFixed(1)}% of SL record</span>}
              </p>
            </Card>
          )
        })}
      </div>

      <Card>
        <CardHeader
          title="Athletes and personal bests"
          action={
            <Segmented<Sex | 'all'>
              size="sm"
              value={sex}
              onChange={setSex}
              options={[
                { value: 'all', label: 'All' },
                { value: 'F', label: 'Girls' },
                { value: 'M', label: 'Boys' },
              ]}
            />
          }
        />
        {list.length === 0 ? (
          <Empty>No athletes registered here yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Athlete</th>
                <th>Group</th>
                {EVENTS.map((e) => (
                  <th key={e} className="text-right">
                    {e}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((a) => {
                const p = pbs.get(a.id) ?? {}
                return (
                  <tr key={a.id}>
                    <td>
                      <AthleteLink uid={a.uid} name={`${a.first_name} ${a.last_name}`} />
                      <div className="font-mono text-[12px] text-muted">{a.uid}</div>
                    </td>
                    <td>
                      <Badge tone="accent">{ageGroupFor(a.dob)}</Badge> <span className="text-muted">{a.sex}</span>
                    </td>
                    {EVENTS.map((e) => (
                      <td key={e} className="tabular text-right font-mono">
                        {p[e] !== undefined ? fmtTime(p[e]) : <span className="text-muted">—</span>}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
