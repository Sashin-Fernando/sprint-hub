import { useEffect, useRef, useState, type ComponentType } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import {
  Building2, ChevronDown, Crosshair, FileUp, Flag, Home, LogOut, Medal, Menu, Moon, School, Search, Sun, Trophy,
  Send, UserCircle, UserPlus, Users, UsersRound, X,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { ROLE_LABEL, type Role } from '../lib/types'
import { initials } from '../lib/format'
import { cx } from './ui'

const APP_NAME = 'Sprint Hub'

interface NavItem { to: string; label: string; icon: ComponentType<{ className?: string }>; roles?: Role[] }
interface NavGroup { label: string; items: NavItem[] }

const STAFF: Role[] = ['admin', 'data_officer']
const SCOUTS: Role[] = ['admin', 'data_officer', 'coach']

const NAV: NavGroup[] = [
  { label: 'Home', items: [{ to: '/', label: 'Overview', icon: Home }] },
  {
    label: 'Performance',
    items: [
      { to: '/leaderboards', label: 'Leaderboards', icon: Trophy },
      { to: '/scout', label: 'Scouting', icon: Crosshair, roles: SCOUTS },
      { to: '/records', label: 'Records', icon: Medal },
    ],
  },
  {
    label: 'Athletes',
    items: [
      { to: '/me', label: 'My profile', icon: UserCircle, roles: ['athlete'] },
      { to: '/athletes', label: 'All athletes', icon: UsersRound },
      { to: '/register', label: 'Register athletes', icon: UserPlus, roles: STAFF },
      { to: '/invite', label: 'Invite athletes', icon: Send, roles: STAFF },
    ],
  },
  {
    label: 'Competitions',
    items: [
      { to: '/competitions', label: 'Competitions', icon: Flag },
      { to: '/results/import', label: 'Import results', icon: FileUp, roles: STAFF },
    ],
  },
  {
    label: 'Platforms',
    items: [
      { to: '/platforms/school', label: 'Schools', icon: School },
      { to: '/platforms/club', label: 'Clubs', icon: Building2 },
    ],
  },
  { label: 'Administration', items: [{ to: '/admin/users', label: 'Users and roles', icon: Users, roles: ['admin'] }] },
]

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className={cx('relative grid size-11 place-items-center rounded-[14px] text-[13px] font-bold', dark ? 'bg-white text-[#141110]' : 'bg-invert text-invert-ink')}>
        SH
        <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-surface bg-accent" />
      </span>
      <span className={cx('text-[21px] tracking-tight', dark && 'text-white')}>{APP_NAME}</span>
    </div>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { profile } = useAuth()
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || (profile && i.roles.includes(profile.role))) })).filter(
    (g) => g.items.length,
  )
  return (
    <nav className="flex h-full flex-col">
      <div className="border-b border-line px-2 pb-6">
        <Logo />
      </div>
      <div className="-mr-2 mt-4 flex-1 space-y-2 overflow-y-auto pr-2">
        {groups.map((g) => (
          <div key={g.label}>
            <button
              className="flex w-full items-center justify-between px-3 py-2.5 text-[14px] text-muted hover:text-ink"
              onClick={() => setClosed((c) => ({ ...c, [g.label]: !c[g.label] }))}
              aria-expanded={!closed[g.label]}
            >
              {g.label}
              <ChevronDown className={cx('size-4 transition', closed[g.label] && '-rotate-90')} />
            </button>
            {!closed[g.label] &&
              g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cx(
                      'my-0.5 flex items-center gap-3 rounded-full px-4 py-3 text-[16px] transition',
                      isActive ? 'bg-invert font-medium text-invert-ink shadow-[0_10px_20px_-12px_rgba(20,17,16,0.7)]' : 'text-ink hover:bg-sunken',
                    )
                  }
                >
                  <item.icon className="size-[18px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
          </div>
        ))}
      </div>
    </nav>
  )
}

interface SearchHit { uid: string; first_name: string; last_name: string; sex: string }

function AthleteSearch() {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setHits([])
      return
    }
    const t = setTimeout(async () => {
      const safe = term.replace(/[%,()]/g, ' ')
      const words = safe.split(/\s+/).filter(Boolean)
      let query = supabase.from('athletes').select('uid, first_name, last_name, sex').limit(8)
      if (/^sla-?\d*/i.test(safe)) query = query.ilike('uid', `${safe.toUpperCase()}%`)
      else
        for (const w of words) query = query.or(`first_name.ilike.%${w}%,last_name.ilike.%${w}%`)
      const { data } = await query
      setHits((data as SearchHit[]) ?? [])
      setActive(0)
    }, 180)
    return () => clearTimeout(t)
  }, [q])

  const go = (uid: string) => {
    setOpen(false)
    setQ('')
    navigate(`/athletes/${uid}`)
  }

  return (
    <div className="relative hidden md:block">
      <div className="flex h-14 w-[300px] items-center gap-3 rounded-full bg-surface px-5">
        <Search className="size-[18px] text-ink-2" />
        <input
          ref={ref}
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1))
            if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
            if (e.key === 'Enter' && hits[active]) go(hits[active].uid)
            if (e.key === 'Escape') ref.current?.blur()
          }}
          placeholder="Search athletes or ID"
          aria-label="Search athletes"
          className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-2"
        />
        <kbd className="font-mono text-[12px] text-ink-2">Ctrl K</kbd>
      </div>
      {open && hits.length > 0 && (
        <ul className="absolute right-0 top-16 z-30 w-[340px] overflow-hidden rounded-[22px] bg-surface p-2 shadow-xl ring-1 ring-line">
          {hits.map((h, i) => (
            <li key={h.uid}>
              <button
                onMouseDown={() => go(h.uid)}
                className={cx('flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left', i === active && 'bg-sunken')}
              >
                <span>{h.first_name} {h.last_name}</span>
                <span className="font-mono text-[12px] text-muted">{h.uid}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  return (
    <button
      onClick={() => setDark((d) => !d)}
      className="grid size-14 place-items-center rounded-full bg-surface hover:bg-sunken"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  )
}

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Overview'],
  [/^\/leaderboards/, 'Leaderboards'],
  [/^\/scout/, 'Scouting'],
  [/^\/records/, 'Records'],
  [/^\/athletes\/.+/, 'Athlete profile'],
  [/^\/athletes/, 'All athletes'],
  [/^\/me/, 'My profile'],
  [/^\/register/, 'Register athletes'],
  [/^\/invite/, 'Invite athletes'],
  [/^\/competitions/, 'Competitions'],
  [/^\/results\/import/, 'Import results'],
  [/^\/platforms\/school/, 'Schools'],
  [/^\/platforms\/club/, 'Clubs'],
  [/^\/organisations/, 'School or club'],
  [/^\/admin/, 'Users and roles'],
]

export default function Layout() {
  const { profile, session, signOut } = useAuth()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const title = TITLES.find(([re]) => re.test(location.pathname))?.[1] ?? ''
  const name = profile?.full_name ?? session?.user.email ?? ''

  return (
    <div className="min-h-screen p-2.5 md:flex md:gap-8 md:p-2.5">
      <aside className="sticky top-2.5 hidden h-[calc(100vh-20px)] w-[300px] shrink-0 rounded-[32px] bg-surface/80 p-6 lg:block">
        <Sidebar />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setMobileOpen(false)}>
          <aside className="h-full w-[300px] bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <button className="mb-4 ml-auto grid size-10 place-items-center rounded-full hover:bg-sunken" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1 px-2 pb-10 md:pr-6">
        <header className="flex items-center justify-between gap-4 py-6 md:py-8">
          <div className="flex items-center gap-3">
            <button className="grid size-11 place-items-center rounded-full bg-surface lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu className="size-5" />
            </button>
            <div>
              <p className="text-[15px] text-muted">
                {profile ? ROLE_LABEL[profile.role] : ''} · {name}
              </p>
              <p className="text-[21px]">{title}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <AthleteSearch />
            <ThemeToggle />
            <div className="hidden h-14 items-center gap-3 rounded-full bg-surface py-1.5 pl-1.5 pr-5 sm:flex">
              <span className="grid size-11 place-items-center rounded-full bg-accent text-[15px] font-medium text-white">{initials(name)}</span>
              <span className="leading-tight">
                <span className="block text-[15px]">{name}</span>
                <span className="block text-[13px] text-muted">{profile ? ROLE_LABEL[profile.role] : ''}</span>
              </span>
            </div>
            <button onClick={() => void signOut()} className="grid size-14 place-items-center rounded-full bg-surface hover:bg-sunken" aria-label="Sign out" title="Sign out">
              <LogOut className="size-5" />
            </button>
          </div>
        </header>
        <main>
          <Outlet />
        </main>
        <p className="mt-10 text-sm text-muted">
          {APP_NAME} · Sri Lanka youth sprints, 100m / 200m / 400m, U12 to U19. Age group is the athlete's age on 31 December of the competition year.
        </p>
      </div>
    </div>
  )
}
