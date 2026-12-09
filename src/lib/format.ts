import type { RecordMark, EventCode, Sex } from './types'

/** 10.85 -> "10.85", 61.2 -> "1:01.20" */
export function fmtTime(s: number | null | undefined): string {
  if (s === null || s === undefined || Number.isNaN(Number(s))) return '—'
  const v = Number(s)
  if (v < 60) return v.toFixed(2)
  const m = Math.floor(v / 60)
  const rest = (v - m * 60).toFixed(2).padStart(5, '0')
  return `${m}:${rest}`
}

/** "1:01.20" or "61.2" -> 61.2; returns null when not a time. */
export function parseTime(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  const mmss = /^(\d{1,2}):(\d{1,2}(?:\.\d{1,3})?)$/.exec(t)
  if (mmss) return Math.round((Number(mmss[1]) * 60 + Number(mmss[2])) * 100) / 100
  if (/^\d{1,3}(\.\d{1,3})?$/.test(t)) return Math.round(Number(t) * 100) / 100
  return null
}

export function fmtWind(w: number | null | undefined): string {
  if (w === null || w === undefined) return ''
  const v = Number(w)
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`
}

export function fmtDate(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!d) return '—'
  return new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', opts)
}

/** Same rule as the database: age on 31 Dec of the given year. */
export function ageGroupFor(dob: string, year = new Date().getFullYear()): string {
  const age = year - Number(dob.slice(0, 4))
  if (age < 12) return 'U12'
  if (age >= 19) return 'OPEN'
  return `U${age + 1}`
}

export function ageOn(dob: string, on = new Date()): number {
  const b = new Date(dob + 'T00:00:00')
  let a = on.getFullYear() - b.getFullYear()
  const m = on.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && on.getDate() < b.getDate())) a--
  return a
}

export function findRecord(records: RecordMark[], scope: RecordMark['scope'], event: EventCode, sex: Sex) {
  return records.find((r) => r.scope === scope && r.event === event && r.sex === sex)
}

/** How close a time is to a reference mark, as % of the reference's speed. */
export function pctOf(time: number, mark: number) {
  return (mark / time) * 100
}

export function gap(time: number, mark: number) {
  const g = time - mark
  return `${g >= 0 ? '+' : '−'}${Math.abs(g).toFixed(2)} s`
}

export function initials(name: string | null | undefined) {
  if (!name) return '?'
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
}

export const currentSeason = () => new Date().getFullYear()

/** Birth-year range for an age group this year (age on 31 Dec). */
export function birthYearsFor(group: string, year = new Date().getFullYear()) {
  if (group === 'U12') return { from: year - 11, to: year }
  const n = Number(group.slice(1))
  return { from: year - (n - 1), to: year - (n - 1) }
}
