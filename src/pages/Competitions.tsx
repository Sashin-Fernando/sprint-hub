import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { PLATFORM_LABEL, type Competition, type Platform } from '../lib/types'
import { fmtDate } from '../lib/format'
import { Badge, Button, Card, CardHeader, Empty, PageHeader, Segmented, Table } from '../components/ui'
import { NewCompetition } from './ImportResults'

type Row = Competition & { results: { count: number }[] }

export default function Competitions() {
  const { hasRole } = useAuth()
  const isStaff = hasRole('admin', 'data_officer')
  const [rows, setRows] = useState<Row[]>([])
  const [filter, setFilter] = useState<Platform | 'all'>('all')
  const [showNew, setShowNew] = useState(false)

  const load = async () => {
    const { data } = await supabase.from('competitions').select('*, results(count)').order('start_date', { ascending: false })
    setRows((data as Row[]) ?? [])
  }
  useEffect(() => {
    void load()
  }, [])

  const list = rows.filter((r) => filter === 'all' || r.platform === filter)

  return (
    <>
      <PageHeader
        eyebrow="Competitions"
        title="Competitions"
        description="Every meet whose results feed the leaderboards. A school meet feeds the school boards, a club meet the club boards."
        action={isStaff && <Button onClick={() => setShowNew((s) => !s)}>{showNew ? 'Cancel' : 'New competition'}</Button>}
      />
      {showNew && (
        <Card className="mb-6">
          <CardHeader title="New competition" />
          <NewCompetition
            onCreated={async () => {
              setShowNew(false)
              await load()
            }}
          />
        </Card>
      )}
      <Card>
        <CardHeader
          title={`${list.length} competitions`}
          action={
            <Segmented<Platform | 'all'>
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'school', label: 'Schools' },
                { value: 'club', label: 'Clubs' },
              ]}
            />
          }
        />
        {list.length === 0 ? (
          <Empty>No competitions yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Competition</th>
                <th>Platform</th>
                <th className="hidden md:table-cell">Level</th>
                <th className="hidden lg:table-cell">Venue</th>
                <th className="text-right">Results</th>
                {isStaff && <th />}
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap text-ink-2">{fmtDate(c.start_date)}</td>
                  <td>
                    <Link className="font-medium hover:text-accent hover:underline" to={`/competitions/${c.id}`}>
                      {c.name}
                    </Link>
                  </td>
                  <td>
                    <Badge tone={c.platform === 'school' ? 'accent' : 'neutral'}>{PLATFORM_LABEL[c.platform].slice(0, -1)}</Badge>
                  </td>
                  <td className="hidden capitalize text-ink-2 md:table-cell">{c.level}</td>
                  <td className="hidden text-ink-2 lg:table-cell">{c.venue}</td>
                  <td className="tabular text-right">{c.results[0]?.count ?? 0}</td>
                  {isStaff && (
                    <td className="text-right">
                      <Link to={`/results/import?competition=${c.id}`} className="text-sm text-muted hover:text-ink">
                        Import results
                      </Link>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
