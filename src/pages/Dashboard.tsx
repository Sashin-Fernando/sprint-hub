import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { useOrganisations } from '../lib/data'
import { AGE_GROUPS, EVENTS, PLATFORM_LABEL, type Competition, type EventCode, type Platform, type Sex } from '../lib/types'
import { currentSeason, fmtDate, fmtTime } from '../lib/format'
import { Card, CardHeader, PageHeader, Segmented, Stat, Table } from '../components/ui'

interface Leader { event: EventCode; sex: Sex; age_group: string; athlete_id: string; full_name: string; time_s: number; entrants: number }
interface Stats { athletes: number; schools: number; clubs: number; competitions: number; results: number; invited: number; active: number }

export default function Dashboard() {
  const { profile } = useAuth()
  const { byId } = useOrganisations()
  const [stats, setStats] = useState<Stats | null>(null)
  const [platform, setPlatform] = useState<Platform>('school')
  const [event, setEvent] = useState<EventCode>('100m')
  const [leaders, setLeaders] = useState<Leader[]>([])
  const [recent, setRecent] = useState<(Competition & { results: { count: number }[] })[]>([])
  const season = currentSeason()

  useEffect(() => {
    supabase.rpc('hub_stats').then(({ data }) => setStats(data as Stats))
    supabase
      .from('competitions')
      .select('*, results(count)')
      .order('start_date', { ascending: false })
      .limit(5)
      .then(({ data }) => setRecent((data as never) ?? []))
  }, [])

  useEffect(() => {
    supabase.rpc('board_leaders', { p_platform: platform, p_season: season }).then(({ data }) => setLeaders((data as Leader[]) ?? []))
  }, [platform, season])

  const leader = (sex: Sex, g: string) => leaders.find((l) => l.event === event && l.sex === sex && l.age_group === g)
  const org = profile?.organisation_id ? byId.get(profile.organisation_id) : undefined
  const first = profile?.full_name?.split(' ')[0]

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={first ? `Good to see you, ${first}` : 'Overview'}
        description="Youth sprint performance across Sri Lankan schools and clubs: 100m, 200m and 400m, U12 to U19."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat accent label="Registered athletes" value={stats?.athletes ?? '—'} sub={stats ? `${stats.active} with an active account` : undefined} />
        <Stat label="Schools and clubs" value={stats ? stats.schools + stats.clubs : '—'} sub={stats ? `${stats.schools} schools · ${stats.clubs} clubs` : undefined} />
        <Stat label="Competitions" value={stats?.competitions ?? '—'} sub="School and club meets" />
        <Stat label="Results on record" value={stats?.results ?? '—'} sub="Every round, every event" />
      </div>

      {(profile?.role === 'athlete' || org) && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[15px] text-ink-2">{profile?.role === 'athlete' ? 'Your record' : 'Your organisation'}</p>
              <p className="mt-1 text-[21px]">{profile?.role === 'athlete' ? 'Personal bests, results and how you compare with the records' : org?.name}</p>
            </div>
            <Link
              to={profile?.role === 'athlete' ? '/me' : `/organisations/${org?.code}`}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-invert px-6 text-invert-ink"
            >
              Open <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <Card>
          <CardHeader
            title={`Board leaders, ${season} season`}
            subtitle="Fastest legal time in each age group. Click a time to open the full top 20."
            action={
              <div className="flex flex-wrap gap-2">
                <Segmented<Platform>
                  size="sm"
                  value={platform}
                  onChange={setPlatform}
                  options={[
                    { value: 'school', label: 'Schools' },
                    { value: 'club', label: 'Clubs' },
                  ]}
                />
                <Segmented<EventCode> size="sm" value={event} onChange={setEvent} options={EVENTS.map((e) => ({ value: e, label: e }))} />
              </div>
            }
          />
          <Table>
            <thead>
              <tr>
                <th>Age group</th>
                <th>Girls</th>
                <th>Boys</th>
              </tr>
            </thead>
            <tbody>
              {AGE_GROUPS.map((g) => (
                <tr key={g}>
                  <td className="font-medium">{g}</td>
                  {(['F', 'M'] as Sex[]).map((sex) => {
                    const l = leader(sex, g)
                    return (
                      <td key={sex}>
                        {l ? (
                          <Link
                            to={`/leaderboards?platform=${platform}&event=${event}&sex=${sex}&age=${g}&season=${season}`}
                            className="group flex items-baseline justify-between gap-3 rounded-xl px-2 py-1 -mx-2 hover:bg-sunken"
                          >
                            <span className="truncate">{l.full_name}</span>
                            <span className="tabular shrink-0 font-mono">
                              {fmtTime(l.time_s)} <span className="text-[12px] text-muted">/{l.entrants}</span>
                            </span>
                          </Link>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-3 text-sm text-muted">/n = athletes ranked on that board · {PLATFORM_LABEL[platform]}</p>
        </Card>

        <Card>
          <CardHeader title="Latest competitions" action={<Link to="/competitions" className="text-sm text-muted hover:text-ink">All</Link>} />
          <ul className="space-y-2">
            {recent.map((c) => (
              <li key={c.id}>
                <Link to={`/competitions/${c.id}`} className="block rounded-[20px] bg-sunken/60 px-4 py-3 hover:bg-sunken">
                  <div className="flex justify-between text-sm text-muted">
                    <span>{fmtDate(c.start_date)}</span>
                    <span>{PLATFORM_LABEL[c.platform].slice(0, -1)} · {c.results[0]?.count ?? 0} results</span>
                  </div>
                  <div className="mt-1">{c.name}</div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}
