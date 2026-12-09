import Papa from 'papaparse'

export type CsvRow = Record<string, string>

/** Normalise "Athlete UID" / "athlete-uid" / " ATHLETE_UID " to "athlete_uid". */
function normaliseHeader(h: string) {
  return h.trim().toLowerCase().replace(/[\s\-.]+/g, '_').replace(/[^a-z0-9_]/g, '')
}

const HEADER_ALIASES: Record<string, string> = {
  uid: 'athlete_uid',
  athlete_id: 'athlete_uid',
  id: 'athlete_uid',
  hpc_id: 'athlete_uid',
  firstname: 'first_name',
  lastname: 'last_name',
  surname: 'last_name',
  date_of_birth: 'dob',
  birth_date: 'dob',
  gender: 'sex',
  mobile: 'phone',
  phone_number: 'phone',
  e_mail: 'email',
  school: 'school_code',
  club: 'club_code',
  mark: 'time',
  result: 'time',
  performance: 'time',
  position: 'place',
  event_name: 'event',
}

export function parseCsv(file: File): Promise<{ rows: CsvRow[]; headers: string[] }> {
  return new Promise((resolve, reject) => {
    Papa.parse<CsvRow>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => {
        const n = normaliseHeader(h)
        return HEADER_ALIASES[n] ?? n
      },
      transform: (v) => (typeof v === 'string' ? v.trim() : v),
      complete: (res) => {
        if (res.errors.length && !res.data.length) reject(new Error(res.errors[0]!.message))
        else resolve({ rows: res.data, headers: res.meta.fields ?? [] })
      },
      error: (err) => reject(err),
    })
  })
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  const csv = Papa.unparse(rows)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
