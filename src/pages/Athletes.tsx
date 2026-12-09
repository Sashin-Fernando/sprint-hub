import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { useOrganisations } from '../lib/data'
import { AGE_GROUPS, type Athlete } from '../lib/types'
import { ageGroupFor, birthYearsFor, fmtDate } from '../lib/format'
import { AthleteLink, Badge, Button, Card, CardHeader, Empty, Input, PageHeader, Select, Table } from '../components/ui'

const PAGE = 50

export default function Athletes() {
  const { hasRole } = useAuth()
  const { orgs, byId } = useOrganisations()
  const [q, setQ] = useState('')
  const [sex, setSex] = useState('')
  const [group, setGroup] = useState('')
  const [org, setOrg] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Athlete[]>([])
  const [total, setTotal] = useState(0)

  useEffect(() => setPage(0), [q, sex, group, org, status])

  useEffect(() => {
    const t = setTimeout(async () => {
      let query = supabase.from('athletes').select('*', { count: 'exact' }).order('last_name').order('first_name')
      const term = q.trim().replace(/[%,()]/g, ' ')
      if (term) {
        if (/^sla-?\d+/i.test(term)) query = query.ilike('uid', `${term.toUpperCase()}%`)
        else for (const w of term.split(/\s+/)) query = query.or(`first_name.ilike.%${w}%,last_name.ilike.%${w}%`)
      }
      if (sex) query = query.eq('sex', sex)
      if (status) query = query.eq('status', status)
      if (org) {
        const o = byId.get(org)
        query = o?.type === 'club' ? query.eq('club_id', org) : query.eq('school_id', org)
      }
      if (group) {
        const { from, to } = birthYearsFor(group)
        query = query.gte('dob', `${from}-01-01`).lte('dob', `${to}-12-31`)
      }
      const { data, count } = await query.range(page * PAGE, page * PAGE + PAGE - 1)
      setRows((data as Athlete[]) ?? [])
      setTotal(count ?? 0)
    }, 200)
    return () => clearTimeout(t)
  }, [q, sex, group, org, status, page, byId.size]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader
        eyebrow="Athletes"
        title="All athletes"
        description="One record per athlete. The athlete ID is permanent and is what results sheets use."
        action={
          hasRole('admin', 'data_officer') && (
            <div className="flex flex-wrap gap-2">
              <Link to={`/invite${org ? `?org=${org}` : ''}`} className="inline-flex h-11 items-center rounded-full bg-surface px-6 hover:bg-sunken">
                Invite athletes
              </Link>
              <Link to="/register" className="inline-flex h-11 items-center rounded-full bg-invert px-6 text-invert-ink">
                Register athletes
              </Link>
            </div>
          )
        }
      />
      <Card className="mb-6">
        <div className="grid gap-3 md:grid-cols-5">
          <Input placeholder="Name or SLA-…" value={q} onChange={(e) => setQ(e.target.value)} className="md:col-span-2" />
          <Select value={sex} onChange={(e) => setSex(e.target.value)} aria-label="Sex">
            <option value="">Girls and boys</option>
            <option value="F">Girls</option>
            <option value="M">Boys</option>
          </Select>
          <Select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Age group">
            <option value="">All age groups</option>
            {AGE_GROUPS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </Select>
          <Select value={org} onChange={(e) => setOrg(e.target.value)} aria-label="School or club">
            <option value="">All schools and clubs</option>
            <optgroup label="Schools">
              {orgs.filter((o) => o.type === 'school').map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Clubs">
              {orgs.filter((o) => o.type === 'club').map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          </Select>
          {hasRole('admin', 'data_officer') && (
            <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Account status">
              <option value="">Any account status</option>
              <option value="registered">Not invited yet</option>
              <option value="invited">Invited</option>
              <option value="active">Active</option>
            </Select>
          )}
        </div>
      </Card>
      <Card>
        <CardHeader title={`${total} athlete${total === 1 ? '' : 's'}`} subtitle="Age group shown for this year" />
        {rows.length === 0 ? (
          <Empty>No athletes match.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Athlete</th>
                <th>Group</th>
                <th className="hidden sm:table-cell">Born</th>
                <th className="hidden md:table-cell">School</th>
                <th className="hidden lg:table-cell">Club</th>
                <th className="hidden md:table-cell">Event</th>
                <th>Account</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td>
                    <AthleteLink uid={a.uid} name={`${a.first_name} ${a.last_name}`} />
                    <div className="font-mono text-[12px] text-muted">{a.uid}</div>
                  </td>
                  <td>
                    <Badge tone="accent">{ageGroupFor(a.dob)}</Badge> <span className="text-muted">{a.sex}</span>
                  </td>
                  <td className="hidden whitespace-nowrap text-ink-2 sm:table-cell">{fmtDate(a.dob)}</td>
                  <td className="hidden text-ink-2 md:table-cell">{a.school_id ? byId.get(a.school_id)?.name : '—'}</td>
                  <td className="hidden text-ink-2 lg:table-cell">{a.club_id ? byId.get(a.club_id)?.name : '—'}</td>
                  <td className="hidden md:table-cell">{a.primary_event ?? '—'}</td>
                  <td>
                    <Badge tone={a.status === 'active' ? 'good' : a.status === 'invited' ? 'warn' : 'neutral'}>
                      {a.status === 'registered' ? 'Not invited' : a.status[0]!.toUpperCase() + a.status.slice(1)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {total > PAGE && (
          <div className="mt-5 flex items-center justify-between">
            <span className="text-sm text-muted">
              {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} of {total}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="secondary" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
    </>
  )
}
