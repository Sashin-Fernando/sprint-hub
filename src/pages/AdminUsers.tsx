import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { supabase, errorText } from '../lib/supabase'
import { useOrganisations } from '../lib/data'
import { inviteStaff } from '../lib/invite'
import { ROLE_LABEL, type Profile, type Role } from '../lib/types'
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Table } from '../components/ui'

const STAFF_ROLES: Role[] = ['admin', 'data_officer', 'coach']

export default function AdminUsers() {
  const { profile: me } = useAuth()
  const { orgs, byId } = useOrganisations()
  const [rows, setRows] = useState<(Profile & { created_at: string })[]>([])
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [f, setF] = useState({ email: '', full_name: '', role: 'data_officer' as Role, organisation_id: '' })
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const { data } = await supabase.from('profiles').select('*').order('role').order('full_name')
    setRows((data as never) ?? [])
  }
  useEffect(() => {
    void load()
  }, [])

  async function update(id: string, patch: Partial<Profile>) {
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setMsg({ tone: 'bad', text: errorText(error) })
    else {
      setMsg({ tone: 'good', text: 'Saved.' })
      await load()
    }
  }

  async function invite(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      const res = await inviteStaff({ ...f, organisation_id: f.organisation_id || null })
      if (!res.ok) throw new Error(res.error ?? 'Invitation failed')
      setMsg({ tone: 'good', text: `Invitation sent to ${f.email}.` })
      setF({ email: '', full_name: '', role: 'data_officer', organisation_id: '' })
      await load()
    } catch (err) {
      setMsg({ tone: 'bad', text: errorText(err) })
    }
    setBusy(false)
  }

  const staff = rows.filter((r) => r.role !== 'athlete')
  const athletes = rows.filter((r) => r.role === 'athlete').length

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Users and roles"
        description="Invite staff and set what each person can do. Athletes are invited from Register athletes and always have the athlete role."
      />
      {msg && (
        <div className="mb-6">
          <Alert tone={msg.tone}>{msg.text}</Alert>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title={`${staff.length} staff accounts`} subtitle={`${athletes} athlete accounts are not listed`} />
          <Table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>School or club</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.full_name ?? '—'} {p.id === me?.id && <Badge>You</Badge>}
                    <div className="text-[13px] text-muted">{p.email}</div>
                  </td>
                  <td>
                    <Select
                      className="h-10 min-w-48 text-[15px]"
                      value={p.role}
                      disabled={p.id === me?.id}
                      onChange={(e) => void update(p.id, { role: e.target.value as Role })}
                    >
                      {STAFF_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td>
                    {p.role === 'coach' ? (
                      <Select className="h-10 min-w-56 text-[15px]" value={p.organisation_id ?? ''} onChange={(e) => void update(p.id, { organisation_id: e.target.value || null })}>
                        <option value="">None</option>
                        {orgs.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <span className="text-muted">{p.organisation_id ? byId.get(p.organisation_id)?.name : 'All'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Invite a staff member" subtitle="They get an e-mail with a link to set a password" />
          <form onSubmit={invite} className="space-y-4">
            <Field label="Full name">
              <Input required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
            </Field>
            <Field label="E-mail">
              <Input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            </Field>
            <Field label="Role">
              <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
            {f.role === 'coach' && (
              <Field label="School or club">
                <Select value={f.organisation_id} onChange={(e) => setF({ ...f, organisation_id: e.target.value })}>
                  <option value="">Choose…</option>
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <div className="rounded-[18px] bg-sunken/60 p-4 text-sm text-ink-2">
              <p><strong>Administrator</strong>: everything, including roles and records.</p>
              <p className="mt-1"><strong>Data entry officer</strong>: registers athletes, sends invitations, imports results.</p>
              <p className="mt-1"><strong>Coach</strong>: views everything, scouts, sees contact details of their school's or club's athletes.</p>
            </div>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Sending…' : 'Send invitation'}
            </Button>
          </form>
        </Card>
      </div>
    </>
  )
}
