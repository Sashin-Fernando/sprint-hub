import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowUpRight } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase, errorText } from '../lib/supabase'
import { useOrganisations } from '../lib/data'
import type { Organisation, Platform } from '../lib/types'
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader } from '../components/ui'

type Row = Organisation & { school_athletes: { count: number }[]; club_athletes: { count: number }[] }

export default function Platforms() {
  const { type } = useParams() as { type: Platform }
  const { hasRole } = useAuth()
  const { reload } = useOrganisations()
  const [rows, setRows] = useState<Row[]>([])
  const [showNew, setShowNew] = useState(false)
  const label = type === 'club' ? 'Clubs' : 'Schools'

  const load = async () => {
    const { data } = await supabase
      .from('organisations')
      .select('*, school_athletes:athletes!athletes_school_id_fkey(count), club_athletes:athletes!athletes_club_id_fkey(count)')
      .eq('type', type)
      .order('name')
    setRows((data as Row[]) ?? [])
  }
  useEffect(() => {
    void load()
  }, [type]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader
        eyebrow="Platforms"
        title={label}
        description={
          type === 'school'
            ? 'Every school with registered sprinters. School meets feed the school leaderboards.'
            : 'Every club with registered sprinters. Club meets feed the club leaderboards. An athlete can belong to one school and one club.'
        }
        action={
          <div className="flex gap-2">
            <Link to={`/leaderboards?platform=${type}`} className="inline-flex h-11 items-center gap-2 rounded-full bg-surface px-5 hover:bg-sunken">
              {label} leaderboards <ArrowUpRight className="size-4" />
            </Link>
            {hasRole('admin', 'data_officer') && <Button onClick={() => setShowNew((s) => !s)}>{showNew ? 'Cancel' : `Add ${type}`}</Button>}
          </div>
        }
      />
      {showNew && (
        <NewOrg
          type={type}
          onCreated={async () => {
            setShowNew(false)
            await Promise.all([load(), reload()])
          }}
        />
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((o) => {
          const n = (type === 'school' ? o.school_athletes : o.club_athletes)[0]?.count ?? 0
          return (
            <Link key={o.id} to={`/organisations/${o.code}`} className="group rounded-[var(--radius-card)] bg-surface p-6 transition hover:-translate-y-0.5">
              <div className="flex items-start justify-between">
                <span className="rounded-md bg-sunken px-2 py-0.5 font-mono text-[12px]">{o.code}</span>
                <ArrowUpRight className="size-5 text-muted group-hover:text-accent" />
              </div>
              <h3 className="mt-5 text-[21px] leading-tight">{o.name}</h3>
              <p className="mt-1 text-muted">
                {[o.district, o.province].filter(Boolean).join(', ')}
              </p>
              <p className="display tabular mt-6 text-[40px]">{n}</p>
              <p className="text-sm text-muted">registered athletes</p>
            </Link>
          )
        })}
      </div>
    </>
  )
}

function NewOrg({ type, onCreated }: { type: Platform; onCreated: () => Promise<void> }) {
  const [f, setF] = useState({ code: '', name: '', district: '', province: '' })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  async function submit(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('organisations').insert({ ...f, code: f.code.toUpperCase().trim(), type })
    if (error) return setError(errorText(error))
    await onCreated()
  }
  return (
    <Card className="mb-6">
      <CardHeader title={`New ${type}`} subtitle="The code is what registration CSVs use in school_code / club_code" />
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-4">
        <Field label="Code" hint="2–20 letters, digits or -">
          <Input required value={f.code} onChange={set('code')} className="font-mono uppercase" />
        </Field>
        <Field label="Name" className="md:col-span-3">
          <Input required value={f.name} onChange={set('name')} />
        </Field>
        <Field label="District">
          <Input value={f.district} onChange={set('district')} />
        </Field>
        <Field label="Province">
          <Input value={f.province} onChange={set('province')} />
        </Field>
        <div className="flex items-end">
          <Button type="submit">Save</Button>
        </div>
        {error && (
          <div className="md:col-span-4">
            <Alert>{error}</Alert>
          </div>
        )}
      </form>
    </Card>
  )
}
