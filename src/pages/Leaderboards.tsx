import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Radio } from 'lucide-react'
import { supabase, errorText } from '../lib/supabase'
import { useRecords } from '../lib/data'
import { AGE_GROUPS, EVENTS, PLATFORM_LABEL, SEX_LABEL, type EventCode, type LeaderRow, type Platform, type Sex } from '../lib/types'
import { currentSeason, findRecord, fmtDate, fmtTime, fmtWind, gap, pctOf } from '../lib/format'
import { Alert, AthleteLink, Badge, Card, CardHeader, Empty, PageHeader, Segmented, Select, Spinner, Table, cx } from '../components/ui'
import { RecordCards } from '../components/RecordCompare'

type PlatformFilter = Platform | 'all'

export default function Leaderboards() {
  const [params, setParams] = useSearchParams()
  const platform = (params.get('platform') as PlatformFilter) || 'school'
  const event = (params.get('event') as EventCode) || '100m'
  const sex = (params.get('sex') as Sex) || 'F'
  const age = params.get('age') || 'U12'
  const season = params.get('season') ?? String(currentSeason())

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    p.set(k, v)
    setParams(p, { replace: true })
  }

  const { records } = useRecords()
  const [rows, setRows] = useState<LeaderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [live, setLive] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('leaderboard', {
      p_platform: platform === 'all' ? null : platform,
      p_event: event,
      p_sex: sex,
      p_age_group: age,
      p_season: season === 'all' ? null : Number(season),
      p_limit: 20,
    })
    setLoading(false)
    if (error) return setError(errorText(error))
    setError('')
    setRows((data as LeaderRow[]) ?? [])
    setUpdatedAt(new Date())
  }, [platform, event, sex, age, season])

  useEffect(() => {
    void load()
  }, [load])

  // Live updates: re-rank when any result is added or changed.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const channel = supabase
      .channel('results-feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'results' }, () => {
        clearTimeout(t)
        t = setTimeout(() => void load(), 800)
      })
      .subscribe((status) => setLive(status === 'SUBSCRIBED'))
    return () => {
      clearTimeout(t)
      void supabase.removeChannel(channel)
    }
  }, [load])

  const sl = findRecord(records, 'sri_lanka', event, sex)
  const oly = findRecord(records, 'olympic', event, sex)
  const seasons = ['all', ...Array.from({ length: 4 }, (_, i) => String(currentSeason() - i))]
  const boardName = `${age} ${platform === 'all' ? 'schools and clubs' : PLATFORM_LABEL[platform].toLowerCase()} ${event}, ${SEX_LABEL[sex].toLowerCase()}`

  return (
    <>
      <PageHeader
        eyebrow="Performance"
        title="Leaderboards"
        description="Top 20 for every board: platform, age group, event and sex. Each athlete's best legal time counts once; the board re-ranks as soon as results are imported."
      />

      <Card className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<PlatformFilter>
            value={platform}
            onChange={(v) => set('platform', v)}
            options={[
              { value: 'school', label: 'Schools' },
              { value: 'club', label: 'Clubs' },
              { value: 'all', label: 'All' },
            ]}
          />
          <Segmented<EventCode> value={event} onChange={(v) => set('event', v)} options={EVENTS.map((e) => ({ value: e, label: e }))} />
          <Segmented<Sex>
            value={sex}
            onChange={(v) => set('sex', v)}
            options={[
              { value: 'F', label: 'Girls' },
              { value: 'M', label: 'Boys' },
            ]}
          />
          <div className="ml-auto w-44">
            <Select value={season} onChange={(e) => set('season', e.target.value)} aria-label="Season">
              {seasons.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'All seasons' : `${s} season`}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="mt-4">
          <Segmented value={age} onChange={(v) => set('age', v)} size="sm" options={AGE_GROUPS.map((g) => ({ value: g, label: g }))} />
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader
            title={`Top 20 · ${boardName}`}
            subtitle={season === 'all' ? 'All seasons' : `${season} season`}
            action={
              <span className="flex items-center gap-2 text-sm text-muted">
                <Radio className={cx('size-4', live ? 'text-good' : 'text-muted')} />
                {live ? 'Live' : 'Offline'} · updated {updatedAt ? updatedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}
              </span>
            }
          />
          {error && <Alert>{error}</Alert>}
          {loading && !rows.length ? (
            <div className="py-10 text-center">
              <Spinner />
            </div>
          ) : rows.length === 0 ? (
            <Empty>No legal times on this board yet. Results appear here as soon as they are imported.</Empty>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  <th>Athlete</th>
                  <th className="hidden md:table-cell">{platform === 'club' ? 'Club' : 'School'}</th>
                  <th className="text-right">Time</th>
                  <th className="hidden text-right sm:table-cell">Wind</th>
                  <th className="hidden lg:table-cell">Where and when</th>
                  <th className="text-right">vs SL record</th>
                  <th className="hidden text-right sm:table-cell">vs Olympic</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.athlete_id}>
                    <td>
                      <span
                        className={cx(
                          'grid size-8 place-items-center rounded-full font-mono text-[13px]',
                          r.rank === 1 ? 'bg-accent text-white' : r.rank <= 3 ? 'bg-invert text-invert-ink' : 'bg-sunken',
                        )}
                      >
                        {r.rank}
                      </span>
                    </td>
                    <td>
                      <AthleteLink uid={r.uid} name={r.full_name} />
                      <div className="font-mono text-[12px] text-muted">{r.uid}</div>
                    </td>
                    <td className="hidden text-ink-2 md:table-cell">{r.organisation ?? '—'}</td>
                    <td className="tabular text-right font-mono text-[17px]">{fmtTime(r.time_s)}</td>
                    <td className="tabular hidden text-right font-mono text-[13px] text-muted sm:table-cell">{fmtWind(r.wind)}</td>
                    <td className="hidden text-[14px] text-ink-2 lg:table-cell">
                      {r.competition}
                      <div className="text-muted">{fmtDate(r.race_date)}</div>
                    </td>
                    <td className="tabular text-right text-[14px]">
                      {sl ? (
                        <>
                          <div className="whitespace-nowrap font-mono">{gap(r.time_s, sl.mark_s)}</div>
                          <div className="text-muted">{pctOf(r.time_s, sl.mark_s).toFixed(1)}%</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="tabular hidden text-right text-[14px] sm:table-cell">
                      {oly ? (
                        <>
                          <div className="whitespace-nowrap font-mono">{gap(r.time_s, oly.mark_s)}</div>
                          <div className="text-muted">{pctOf(r.time_s, oly.mark_s).toFixed(1)}%</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="mt-4 text-sm text-muted">
            % is the share of record speed (record time ÷ athlete time). 100m and 200m marks with wind over +2.0 m/s are not counted.
          </p>
        </Card>

        <div className="space-y-6">
          <RecordCards event={event} sex={sex} sl={sl} oly={oly} />
          {rows[0] && (
            <Card>
              <p className="text-[15px] text-ink-2">Board leader</p>
              <p className="mt-2 text-[19px]">{rows[0].full_name}</p>
              <p className="display tabular mt-3 text-[56px]">{fmtTime(rows[0].time_s)}</p>
              <p className="mt-2 text-sm text-muted">
                {rows.length} ranked{rows.length === 20 ? ' (top 20 shown)' : ''} · <Badge tone="accent">{age}</Badge>
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
