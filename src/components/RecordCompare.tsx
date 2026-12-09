import type { EventCode, RecordMark, Sex } from '../lib/types'
import { SEX_LABEL } from '../lib/types'
import { fmtTime, gap, pctOf } from '../lib/format'
import { Badge, Card } from './ui'

export function RecordCards({ event, sex, sl, oly }: { event: EventCode; sex: Sex; sl?: RecordMark; oly?: RecordMark }) {
  return (
    <Card>
      <p className="text-[15px] text-ink-2">
        Reference marks · {event} {sex === 'F' ? 'women' : 'men'}
      </p>
      <div className="mt-4 space-y-4">
        <RecordLine label="Sri Lanka record" rec={sl} />
        <RecordLine label="Olympic record" rec={oly} />
      </div>
    </Card>
  )
}

function RecordLine({ label, rec }: { label: string; rec?: RecordMark }) {
  return (
    <div className="rounded-[20px] bg-sunken/70 p-4">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{label}</span>
        {rec && !rec.verified && <Badge tone="warn">Needs checking</Badge>}
      </div>
      <div className="display tabular mt-2 text-[36px]">{rec ? fmtTime(rec.mark_s) : '—'}</div>
      {rec && (
        <div className="mt-1 text-sm text-ink-2">
          {rec.holder}
          {rec.country ? ` (${rec.country})` : ''}
          {rec.year ? ` · ${rec.year}` : ''}
        </div>
      )}
    </div>
  )
}

/**
 * Horizontal comparison: athlete PB against SL and Olympic records,
 * drawn as "share of record speed" bars on one 0-100% axis.
 */
export function RecordBars({ time, sl, oly, sex }: { time: number; sl?: RecordMark; oly?: RecordMark; sex: Sex }) {
  const items = [
    { label: 'Sri Lanka record', rec: sl },
    { label: 'Olympic record', rec: oly },
  ].filter((i) => i.rec) as { label: string; rec: RecordMark }[]
  if (!items.length) return <p className="text-sm text-muted">No reference marks set for {SEX_LABEL[sex].toLowerCase()} yet.</p>
  return (
    <div className="space-y-3">
      {items.map(({ label, rec }) => {
        const pct = Math.min(100, pctOf(time, rec.mark_s))
        return (
          <div key={label}>
            <div className="mb-1 flex justify-between text-[13px]">
              <span className="text-ink-2">
                {label} <span className="font-mono text-muted">{fmtTime(rec.mark_s)}</span>
              </span>
              <span className="tabular font-mono">
                {pct.toFixed(1)}% · {gap(time, rec.mark_s)}
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-sunken"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Number(pct.toFixed(1))}
              aria-label={`${label}: ${pct.toFixed(1)} percent of record speed`}
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
