import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { AGE_GROUPS, EVENTS, PLATFORM_LABEL, type Competition, type EventCode, type Result, type Sex } from '../lib/types'
import { fmtDate, fmtTime, fmtWind } from '../lib/format'
import { AthleteLink, Badge, Card, CardHeader, Empty, PageHeader, Segmented, Spinner, Table } from '../components/ui'

type Row = Result & { athletes: { uid: string; first_name: string; last_name: string } | null }

export default function CompetitionDetail() {
  const { id } = useParams()
  const { hasRole } = useAuth()
  const [comp, setComp] = useState<Competition | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [event, setEvent] = useState<EventCode>('100m')
  const [sex, setSex] = useState<Sex>('F')

  useEffect(() => {
    void (async () => {
      const [c, r] = await Promise.all([
        supabase.from('competitions').select('*').eq('id', id!).maybeSingle(),
        supabase.from('results').select('*, athletes(uid, first_name, last_name)').eq('competition_id', id!),
      ])
      setComp(c.data as Competition)
      setRows((r.data as Row[]) ?? [])
    })()
  }, [id])

  const groups = useMemo(() => {
    const list = (rows ?? []).filter((r) => r.event === event && r.sex === sex)
    const order = [...AGE_GROUPS, 'OPEN']
    return order
      .map((g) => ({
        group: g,
        rows: list
          .filter((r) => r.age_group === g)
          .sort((a, b) => (a.time_s ?? 9999) - (b.time_s ?? 9999)),
      }))
      .filter((g) => g.rows.length)
  }, [rows, event, sex])

  if (!comp || !rows)
    return (
      <div className="py-20 text-center">
        <Spinner />
      </div>
    )

  return (
    <>
      <PageHeader
        eyebrow={`${PLATFORM_LABEL[comp.platform].slice(0, -1)} meet · ${comp.level} · ${fmtDate(comp.start_date)}`}
        title={comp.name}
        description={comp.venue ?? undefined}
        action={
          hasRole('admin', 'data_officer') && (
            <Link to={`/results/import?competition=${comp.id}`} className="inline-flex h-11 items-center rounded-full bg-invert px-6 text-invert-ink">
              Import results
            </Link>
          )
        }
      />
      <Card className="mb-6">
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
          <span className="ml-auto self-center text-sm text-muted">{rows.length} results in this meet</span>
        </div>
      </Card>
      {groups.length === 0 ? (
        <Empty>No {event} results for {sex === 'F' ? 'girls' : 'boys'} at this meet.</Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {groups.map((g) => (
            <Card key={g.group}>
              <CardHeader title={`${g.group} ${event}`} subtitle={`${g.rows.length} athletes`} />
              <Table>
                <thead>
                  <tr>
                    <th>Pl</th>
                    <th>Athlete</th>
                    <th className="text-right">Time</th>
                    <th className="text-right">Wind</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="tabular w-10">{r.place ?? ''}</td>
                      <td>{r.athletes && <AthleteLink uid={r.athletes.uid} name={`${r.athletes.first_name} ${r.athletes.last_name}`} />}</td>
                      <td className="tabular text-right font-mono">{r.status === 'OK' ? fmtTime(r.time_s) : <Badge tone="bad">{r.status}</Badge>}</td>
                      <td className="tabular text-right font-mono text-[13px] text-muted">{fmtWind(r.wind)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
