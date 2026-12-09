export type Role = 'admin' | 'data_officer' | 'coach' | 'athlete'
export type Sex = 'F' | 'M'
export type EventCode = '100m' | '200m' | '400m'
export type Platform = 'school' | 'club'
export type ResultStatus = 'OK' | 'DNF' | 'DNS' | 'DQ'

export const EVENTS: EventCode[] = ['100m', '200m', '400m']
export const AGE_GROUPS = ['U12', 'U13', 'U14', 'U15', 'U16', 'U17', 'U18', 'U19'] as const
export type AgeGroup = (typeof AGE_GROUPS)[number]

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrator',
  data_officer: 'Data entry officer',
  coach: 'Coach (school or club)',
  athlete: 'Athlete',
}

export const PLATFORM_LABEL: Record<Platform, string> = { school: 'Schools', club: 'Clubs' }
export const SEX_LABEL: Record<Sex, string> = { F: 'Girls', M: 'Boys' }

export interface Profile {
  id: string
  full_name: string | null
  email: string | null
  role: Role
  organisation_id: string | null
  athlete_id: string | null
}

export interface Organisation {
  id: string
  code: string
  name: string
  type: Platform
  district: string | null
  province: string | null
}

export interface Athlete {
  id: string
  uid: string
  first_name: string
  last_name: string
  dob: string
  sex: Sex
  school_id: string | null
  club_id: string | null
  primary_event: EventCode | null
  user_id: string | null
  status: 'registered' | 'invited' | 'active' | 'inactive'
  created_at: string
}

export interface Competition {
  id: string
  name: string
  platform: Platform
  level: string
  venue: string | null
  start_date: string
}

export interface Result {
  id: string
  competition_id: string
  athlete_id: string
  event: EventCode
  round: string
  status: ResultStatus
  time_s: number | null
  wind: number | null
  place: number | null
  sex: Sex
  age_group: string
  platform: Platform
  race_date: string
}

export interface RecordMark {
  id: string
  scope: 'sri_lanka' | 'olympic'
  event: EventCode
  sex: Sex
  mark_s: number
  holder: string
  country: string | null
  year: number | null
  venue: string | null
  verified: boolean
}

export interface LeaderRow {
  rank: number
  athlete_id: string
  uid: string
  full_name: string
  organisation: string | null
  time_s: number
  wind: number | null
  competition: string
  race_date: string
}
