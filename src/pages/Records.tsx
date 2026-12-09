import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { supabase, errorText } from '../lib/supabase'
import { useRecords } from '../lib/data'
import { EVENTS, type EventCode, type RecordMark, type Sex } from '../lib/types'
import { findRecord, fmtTime, gap, parseTime, pctOf } from '../lib/format'
import { Alert, AthleteLink, Badge, Button, Card, CardHeader, Input, PageHeader, Table } from '../components/ui'

interface Best { uid: string; full_name: string; time_s: number; age_group: string }

export default function Records() {
  const { hasRole } = useAuth()
  const { records, reload } = useRecords()
  const isAdmin = hasRole('admin')
  const [bests, setBests] = useState<Record<string, Best | undefined>>({})

  // Best youth mark in the hub for each event and sex (any age group, any platform)
  useEffect(() => {
    void (async () => {
      const out: Record<string, Best | undefined> = {}
      const { data } = await supabase
        .from('results')
        .select('event, sex, time_s, age_group, wind, athletes(uid, first_name, last_name)')
        .eq('status', 'OK')
        .neq('age_group', 'OPEN')
        .order('time_s', { ascending: true })
        .limit(2000)
      type Row = { event: EventCode; sex: Sex; time_s: number; age_group: string; wind: number | null; athletes: { uid: string; first_name: string; last_name: string } | null }
      for (const r of (data as unknown as Row[]) ?? []) {
        if (r.event !== '400m' && r.wind !== null && r.wind > 2) continue
        const k = `${r.event}-${r.sex}`
        if (!out[k] && r.athletes) out[k] = { uid: r.athletes.uid, full_name: `${r.athletes.first_name} ${r.athletes.last_name}`, time_s: r.time_s, age_group: r.age_group }
      }
      setBests(out)
    })()
  }, [])

  return (
    <>
      <PageHeader
        eyebrow="Performance"
        title="Records"
        description="The Sri Lankan national record and the Olympic record for each event, next to the fastest youth mark in the hub. Profiles and leaderboards compare every time against these marks."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        {(['F', 'M'] as Sex[]).map((sex) => (
          <Card key={sex}>
            <CardHeader title={sex === 'F' ? 'Women' : 'Men'} subtitle="Senior records and the best youth mark in the hub" />
            <Table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th className="text-right">Sri Lanka</th>
                  <th className="text-right">Olympic</th>
                  <th className="text-right">Best youth (hub)</th>
                </tr>
              </thead>
              <tbody>
                {EVENTS.map((ev) => {
                  const sl = findRecord(records, 'sri_lanka', ev, sex)
                  const oly = findRecord(records, 'olympic', ev, sex)
                  const b = bests[`${ev}-${sex}`]
                  return (
                    <tr key={ev}>
                      <td className="font-medium">{ev}</td>
                      <td className="text-right">
                        <div className="tabular font-mono text-[17px]">{sl ? fmtTime(sl.mark_s) : '—'}</div>
                        <div className="text-[12px] text-muted">{sl?.holder}</div>
                      </td>
                      <td className="text-right">
                        <div className="tabular font-mono text-[17px]">{oly ? fmtTime(oly.mark_s) : '—'}</div>
                        <div className="text-[12px] text-muted">
                          {oly?.holder} {oly?.year}
                        </div>
                      </td>
                      <td className="text-right">
                        {b ? (
                          <>
                            <div className="tabular font-mono text-[17px]">{fmtTime(b.time_s)}</div>
                            <div className="text-[12px]">
                              <AthleteLink uid={b.uid} name={b.full_name} /> · {b.age_group}
                            </div>
                            {sl && <div className="text-[12px] text-muted">{pctOf(b.time_s, sl.mark_s).toFixed(1)}% of SL record · {gap(b.time_s, sl.mark_s)}</div>}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          </Card>
        ))}
      </div>

      {isAdmin && <RecordEditor records={records} onSaved={reload} />}
      {!isAdmin && records.some((r) => !r.verified) && (
        <p className="mt-6 text-sm text-muted">Marks labelled "needs checking" have not yet been confirmed by an administrator.</p>
      )}
    </>
  )
}

function RecordEditor({ records, onSaved }: { records: RecordMark[]; onSaved: () => Promise<void> }) {
  const [drafts, setDrafts] = useState<Record<string, Partial<RecordMark> & { mark?: string }>>({})
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  async function save(r: RecordMark) {
    const d = drafts[r.id] ?? {}
    const mark = d.mark !== undefined ? parseTime(d.mark) : r.mark_s
    if (mark === null) return setMsg({ tone: 'bad', text: 'Mark must be a time like 10.06 or 1:02.50' })
    const { error } = await supabase
      .from('records')
      .update({
        mark_s: mark,
        holder: d.holder ?? r.holder,
        year: d.year ?? r.year,
        venue: d.venue ?? r.venue,
        verified: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', r.id)
    if (error) return setMsg({ tone: 'bad', text: errorText(error) })
    setDrafts((x) => ({ ...x, [r.id]: {} }))
    setMsg({ tone: 'good', text: 'Record saved and marked as checked.' })
    await onSaved()
  }

  const sorted = [...records].sort((a, b) => a.scope.localeCompare(b.scope) || a.sex.localeCompare(b.sex) || a.event.localeCompare(b.event))
  return (
    <Card className="mt-6">
      <CardHeader title="Edit reference marks" subtitle="Administrators only. Saving a row marks it as checked." />
      {msg && (
        <div className="mb-4">
          <Alert tone={msg.tone}>{msg.text}</Alert>
        </div>
      )}
      <Table>
        <thead>
          <tr>
            <th>Record</th>
            <th>Mark</th>
            <th>Holder</th>
            <th>Year</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const d = drafts[r.id] ?? {}
            const upd = (patch: Partial<RecordMark> & { mark?: string }) => setDrafts((x) => ({ ...x, [r.id]: { ...x[r.id], ...patch } }))
            return (
              <tr key={r.id}>
                <td className="whitespace-nowrap">
                  {r.scope === 'olympic' ? 'Olympic' : 'Sri Lanka'} · {r.event} {r.sex === 'F' ? 'W' : 'M'}
                </td>
                <td>
                  <Input className="h-10 w-28 font-mono" value={d.mark ?? fmtTime(r.mark_s)} onChange={(e) => upd({ mark: e.target.value })} />
                </td>
                <td>
                  <Input className="h-10 min-w-48" value={d.holder ?? r.holder} onChange={(e) => upd({ holder: e.target.value })} />
                </td>
                <td>
                  <Input className="h-10 w-24" value={d.year ?? r.year ?? ''} onChange={(e) => upd({ year: e.target.value ? Number(e.target.value) : null })} />
                </td>
                <td>{r.verified ? <Badge tone="good">Checked</Badge> : <Badge tone="warn">Needs checking</Badge>}</td>
                <td className="text-right">
                  <Button variant="secondary" className="h-9 px-4" onClick={() => void save(r)}>
                    Save
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </Table>
    </Card>
  )
}
