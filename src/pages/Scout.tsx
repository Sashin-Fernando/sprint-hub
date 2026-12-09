import { useState, type FormEvent } from 'react'
import { Download } from 'lucide-react'
import { supabase, errorText } from '../lib/supabase'
import { useRecords } from '../lib/data'
import { AGE_GROUPS, EVENTS, type EventCode, type Platform, type Sex } from '../lib/types'
import { currentSeason, findRecord, fmtDate, fmtTime, gap, parseTime, pctOf } from '../lib/format'
import { downloadCsv } from '../lib/csv'
import { Alert, AthleteLink, Badge, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Segmented, Select, Table, cx } from '../components/ui'

interface ScoutRow {
  athlete_id: string
  uid: string
  full_name: string
  age_group: string
  school: string | null
  club: string | null
  district: string | null
  best_s: number
  best_date: string
  races: number
  last_race: string
}

export default function Scout() {
  const { records } = useRecords()
  const [event, setEvent] = useState<EventCode>('100m')
  const [sex, setSex] = useState<Sex>('M')
  const [threshold, setThreshold] = useState('12.00')
  const [ages, setAges] = useState<string[]>([])
  const [platform, setPlatform] = useState<Platform | 'all'>('all')
  const [season, setSeason] = useState(String(currentSeason()))
  const [district, setDistrict] = useState('')
  const [rows, setRows] = useState<ScoutRow[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const sl = findRecord(records, 'sri_lanka', event, sex)
  const oly = findRecord(records, 'olympic', event, sex)

  async function run(e?: FormEvent) {
    e?.preventDefault()
    const max = parseTime(threshold)
    if (max === null) return setError('Threshold must be a time, for example 11.80 or 1:02.50.')
    setBusy(true)
    setError('')
    const { data, error } = await supabase.rpc('scout', {
      p_event: event,
      p_sex: sex,
      p_max_time: max,
      p_age_groups: ages.length ? ages : null,
      p_platform: platform === 'all' ? null : platform,
      p_season: season === 'all' ? null : Number(season),
      p_district: district.trim() || null,
    })
    setBusy(false)
    if (error) return setError(errorText(error))
    setRows((data as ScoutRow[]) ?? [])
  }

  const presetFromRecord = (factor: number) => sl && setThreshold(fmtTime(Math.round(sl.mark_s * factor * 100) / 100))

  return (
    <>
      <PageHeader
        eyebrow="Performance"
        title="Scouting"
        description="Find every athlete whose best legal time is at or under a threshold. Narrow by age group, platform, season and district, then export the list."
      />

      <Card className="mb-6">
        <form onSubmit={run} className="space-y-5">
          <div className="flex flex-wrap gap-3">
            <Segmented<EventCode> value={event} onChange={setEvent} options={EVENTS.map((e) => ({ value: e, label: e }))} />
            <Segmented<Sex>
              value={sex}
              onChange={setSex}
              options={[
                { value: 'F', label: 'Girls' },
                { value: 'M', label: 'Boys' },
              ]}
            />
            <Segmented<Platform | 'all'>
              value={platform}
              onChange={setPlatform}
              options={[
                { value: 'all', label: 'Schools and clubs' },
                { value: 'school', label: 'Schools' },
                { value: 'club', label: 'Clubs' },
              ]}
            />
          </div>

          <div>
            <p className="mb-2 text-[15px] text-ink-2">Age groups (none selected = all)</p>
            <div className="flex flex-wrap gap-2">
              {AGE_GROUPS.map((g) => {
                const on = ages.includes(g)
                return (
                  <button
                    type="button"
                    key={g}
                    aria-pressed={on}
                    onClick={() => setAges((a) => (on ? a.filter((x) => x !== g) : [...a, g]))}
                    className={cx('h-9 rounded-full px-4 text-sm font-medium', on ? 'bg-accent text-white' : 'bg-sunken text-ink-2 hover:text-ink')}
                  >
                    {g}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Best time at or under" hint="Seconds, or m:ss.xx for 400m">
              <Input value={threshold} onChange={(e) => setThreshold(e.target.value)} inputMode="decimal" className="font-mono" />
            </Field>
            <Field label="Season">
              <Select value={season} onChange={(e) => setSeason(e.target.value)}>
                <option value="all">All seasons</option>
                {Array.from({ length: 4 }, (_, i) => String(currentSeason() - i)).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="District (optional)">
              <Input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Kandy" />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={busy} className="h-[52px] w-full">
                {busy ? 'Searching…' : 'Find athletes'}
              </Button>
            </div>
          </div>

          {sl && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              Quick thresholds from the Sri Lanka record ({fmtTime(sl.mark_s)}):
              {[1.05, 1.1, 1.15, 1.2].map((f) => (
                <button type="button" key={f} onClick={() => presetFromRecord(f)} className="rounded-full bg-sunken px-3 py-1 font-mono text-ink-2 hover:text-ink">
                  +{Math.round((f - 1) * 100)}% = {fmtTime(Math.round(sl.mark_s * f * 100) / 100)}
                </button>
              ))}
            </div>
          )}
        </form>
      </Card>

      {error && (
        <div className="mb-6">
          <Alert>{error}</Alert>
        </div>
      )}

      {rows && (
        <Card>
          <CardHeader
            title={`${rows.length} athlete${rows.length === 1 ? '' : 's'} at or under ${threshold}`}
            subtitle={`${event} ${sex === 'F' ? 'girls' : 'boys'} · ${ages.length ? ages.join(', ') : 'all age groups'} · ${season === 'all' ? 'all seasons' : season}`}
            action={
              rows.length > 0 && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    downloadCsv(
                      `scout_${event}_${sex}_${threshold}.csv`,
                      rows.map((r) => ({
                        athlete_uid: r.uid,
                        name: r.full_name,
                        age_group: r.age_group,
                        school: r.school ?? '',
                        club: r.club ?? '',
                        district: r.district ?? '',
                        event,
                        best: fmtTime(r.best_s),
                        best_date: r.best_date,
                        races: r.races,
                        vs_sl_record: sl ? gap(r.best_s, sl.mark_s) : '',
                      })),
                    )
                  }
                >
                  <Download className="size-4" /> Export CSV
                </Button>
              )
            }
          />
          {rows.length === 0 ? (
            <Empty>No athlete meets this threshold. Try a slower time or more age groups.</Empty>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Athlete</th>
                  <th>Now</th>
                  <th className="hidden md:table-cell">School / club</th>
                  <th className="hidden lg:table-cell">District</th>
                  <th className="text-right">Best</th>
                  <th className="hidden text-right sm:table-cell">Races</th>
                  <th className="text-right">vs SL record</th>
                  <th className="hidden text-right md:table-cell">vs Olympic</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.athlete_id}>
                    <td>
                      <AthleteLink uid={r.uid} name={r.full_name} />
                      <div className="font-mono text-[12px] text-muted">{r.uid}</div>
                    </td>
                    <td>
                      <Badge tone="accent">{r.age_group}</Badge>
                    </td>
                    <td className="hidden text-[14px] text-ink-2 md:table-cell">
                      {r.school ?? '—'}
                      {r.club && <div className="text-muted">{r.club}</div>}
                    </td>
                    <td className="hidden text-ink-2 lg:table-cell">{r.district ?? '—'}</td>
                    <td className="tabular text-right">
                      <div className="font-mono text-[17px]">{fmtTime(r.best_s)}</div>
                      <div className="text-[12px] text-muted">{fmtDate(r.best_date)}</div>
                    </td>
                    <td className="tabular hidden text-right sm:table-cell">{r.races}</td>
                    <td className="tabular text-right text-[14px]">
                      {sl ? (
                        <>
                          <div className="whitespace-nowrap font-mono">{gap(r.best_s, sl.mark_s)}</div>
                          <div className="text-muted">{pctOf(r.best_s, sl.mark_s).toFixed(1)}%</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="tabular hidden text-right text-[14px] md:table-cell">
                      {oly ? (
                        <>
                          <div className="whitespace-nowrap font-mono">{gap(r.best_s, oly.mark_s)}</div>
                          <div className="text-muted">{pctOf(r.best_s, oly.mark_s).toFixed(1)}%</div>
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
          <p className="mt-4 text-sm text-muted">"Now" is the athlete's age group this year. Best times count only legal-wind marks.</p>
        </Card>
      )}
    </>
  )
}
