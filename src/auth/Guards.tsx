import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from './AuthProvider'
import type { Role } from '../lib/types'
import { Card, Spinner } from '../components/ui'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <>{children}</>
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { profile, loading } = useAuth()
  if (loading || !profile) return <FullPageSpinner />
  if (!roles.includes(profile.role)) {
    return (
      <Card className="max-w-xl">
        <h2 className="text-lg font-medium">Not available for your role</h2>
        <p className="mt-1 text-muted">
          This page is for {roles.map((r) => r.replace('_', ' ')).join(', ')} accounts. Ask an administrator if you need access.
        </p>
      </Card>
    )
  }
  return <>{children}</>
}

function FullPageSpinner() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <Spinner />
    </div>
  )
}
