import { Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import { RequireAuth, RequireRole } from './auth/Guards'
import { useAuth } from './auth/AuthProvider'
import Login from './pages/Login'
import SetPassword from './pages/SetPassword'
import Dashboard from './pages/Dashboard'
import Leaderboards from './pages/Leaderboards'
import Scout from './pages/Scout'
import Records from './pages/Records'
import Athletes from './pages/Athletes'
import AthleteProfile from './pages/AthleteProfile'
import Register from './pages/Register'
import Invite from './pages/Invite'
import Competitions from './pages/Competitions'
import CompetitionDetail from './pages/CompetitionDetail'
import ImportResults from './pages/ImportResults'
import Platforms from './pages/Platforms'
import OrganisationDetail from './pages/OrganisationDetail'
import AdminUsers from './pages/AdminUsers'
import { Card } from './components/ui'

const STAFF = ['admin', 'data_officer'] as const

function MyProfile() {
  const { profile } = useAuth()
  if (!profile?.athlete_id) {
    return (
      <Card className="max-w-xl">
        <h2 className="text-lg font-medium">No athlete record linked</h2>
        <p className="mt-1 text-muted">Your account is not linked to an athlete record yet. Ask your data entry officer to check your invitation.</p>
      </Card>
    )
  }
  return <AthleteProfile athleteId={profile.athlete_id} />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/set-password" element={<SetPassword />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="leaderboards" element={<Leaderboards />} />
        <Route path="scout" element={<RequireRole roles={['admin', 'data_officer', 'coach']}><Scout /></RequireRole>} />
        <Route path="records" element={<Records />} />
        <Route path="athletes" element={<Athletes />} />
        <Route path="athletes/:uid" element={<AthleteProfile />} />
        <Route path="me" element={<MyProfile />} />
        <Route path="register" element={<RequireRole roles={[...STAFF]}><Register /></RequireRole>} />
        <Route path="invite" element={<RequireRole roles={[...STAFF]}><Invite /></RequireRole>} />
        <Route path="competitions" element={<Competitions />} />
        <Route path="competitions/:id" element={<CompetitionDetail />} />
        <Route path="results/import" element={<RequireRole roles={[...STAFF]}><ImportResults /></RequireRole>} />
        <Route path="platforms/:type" element={<Platforms />} />
        <Route path="organisations/:code" element={<OrganisationDetail />} />
        <Route path="admin/users" element={<RequireRole roles={['admin']}><AdminUsers /></RequireRole>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
