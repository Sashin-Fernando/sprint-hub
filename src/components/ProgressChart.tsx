import { useMemo, useRef, useState } from 'react'
import { fmtDate, fmtTime, fmtWind } from '../lib/format'

export interface ChartPoint {
  date: string
  time: number
  competition: string
  wind: number | null
}

/**
 * One-series progression chart. The y axis is inverted so that a faster
 * time sits higher. Hover (or focus + arrow keys) shows the race.
 */
export function ProgressChart({ points, height = 260 }: { points: ChartPoint[]; height?: number }) {
  const W = 720
  const H = height
  const pad = { l: 52, r: 30, t: 16, b: 32 }
  const [hover, setHover] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const geo = useMemo(() => {
    const xs = points.map((p) => new Date(p.date + 'T00:00:00').getTime())
    const ys = points.map((p) => p.time)
    let x0 = Math.min(...xs)
    let x1 = Math.max(...xs)
    if (x0 === x1) {
      x0 -= 86400000 * 15
      x1 += 86400000 * 15
    }
    const ymin = Math.min(...ys)
    const ymax = Math.max(...ys)
    const span = Math.max(ymax - ymin, ymin * 0.02)
    const lo = ymin - span * 0.15
    const hi = ymax + span * 0.15
    const sx = (t: number) => pad.l + ((t - x0) / (x1 - x0)) * (W - pad.l - pad.r)
    // inverted: faster (lower) times at the top
    const sy = (v: number) => pad.t + ((v - lo) / (hi - lo)) * (H - pad.t - pad.b)
    const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4)
    const xticks = Array.from({ length: Math.min(5, points.length) }, (_, i) => x0 + ((x1 - x0) * i) / Math.max(1, Math.min(5, points.length) - 1))
    return { xs: xs.map(sx), ys: ys.map(sy), ticks, sy, xticks, sx }
  }, [points, H])

  if (points.length === 0) return null

  const path = geo.xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${geo.ys[i]!.toFixed(1)}`).join(' ')
  const best = Math.min(...points.map((p) => p.time))

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    let idx = 0
    let d = Infinity
    geo.xs.forEach((px, i) => {
      if (Math.abs(px - x) < d) {
        d = Math.abs(px - x)
        idx = i
      }
    })
    setHover(idx)
  }

  const h = hover !== null ? points[hover] : null
  const hx = hover !== null ? geo.xs[hover]! : 0
  const hy = hover !== null ? geo.ys[hover]! : 0

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none select-none"
        role="img"
        aria-label={`Progression over ${points.length} races, best ${fmtTime(best)}`}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setHover((v) => Math.min((v ?? -1) + 1, points.length - 1))
          if (e.key === 'ArrowLeft') setHover((v) => Math.max((v ?? points.length) - 1, 0))
        }}
        onBlur={() => setHover(null)}
      >
        {geo.ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={geo.sy(t)} y2={geo.sy(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={pad.l - 10} y={geo.sy(t) + 4} textAnchor="end" className="fill-[var(--muted)] font-mono text-[11px]">
              {fmtTime(t)}
            </text>
          </g>
        ))}
        {geo.xticks.map((t, i, arr) => (
          <text key={t} x={geo.sx(t)} y={H - 8} textAnchor={arr.length > 1 && i === arr.length - 1 ? 'end' : i === 0 && arr.length > 1 ? 'start' : 'middle'} className="fill-[var(--muted)] font-mono text-[11px]">
            {new Date(t).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })}
          </text>
        ))}
        <text x={pad.l} y={10} className="fill-[var(--muted)] text-[11px]">
          ↑ faster
        </text>
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && <line x1={hx} x2={hx} y1={pad.t} y2={H - pad.b} stroke="var(--muted)" strokeDasharray="3 3" strokeWidth={1} />}
        {geo.xs.map((x, i) => (
          <circle
            key={i}
            cx={x}
            cy={geo.ys[i]}
            r={points[i]!.time === best ? 6 : 4}
            fill={points[i]!.time === best ? 'var(--accent)' : 'var(--surface)'}
            stroke="var(--accent)"
            strokeWidth={2}
          />
        ))}
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-[240px] -translate-x-1/2 -translate-y-full rounded-2xl bg-invert px-3 py-2 text-[13px] text-invert-ink shadow-lg"
          style={{ left: `${(hx / W) * 100}%`, top: `${(hy / H) * 100}%`, marginTop: -12 }}
        >
          <div className="font-mono text-[15px]">
            {fmtTime(h.time)} {h.wind !== null && <span className="opacity-70">({fmtWind(h.wind)})</span>}
            {h.time === best && <span className="ml-1 opacity-80">PB</span>}
          </div>
          <div className="opacity-80">{h.competition}</div>
          <div className="opacity-60">{fmtDate(h.date)}</div>
        </div>
      )}
    </div>
  )
}
