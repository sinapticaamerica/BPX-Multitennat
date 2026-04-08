import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth'
import Layout from '@/components/layout/Layout'
import LoginPage from '@/pages/LoginPage'
import DashboardPage from '@/pages/DashboardPage'
import ExtensionsPage from '@/pages/ExtensionsPage'
import QueuesPage from '@/pages/QueuesPage'
import IvrPage from '@/pages/IvrPage'
import CdrPage from '@/pages/CdrPage'
import RecordingsPage from '@/pages/RecordingsPage'
import UsersPage from '@/pages/UsersPage'
import TenantsPage from '@/pages/TenantsPage'

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = useAuthStore(s => s.token)
  if (!token) return <Navigate to="/login" replace />
  return <>{children}</>
}

function RequireSuper({ children }: { children: React.ReactNode }) {
  const user = useAuthStore(s => s.user)
  if (user?.role !== 'superadmin') return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route path="/" element={
        <RequireAuth>
          <Layout />
        </RequireAuth>
      }>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard"   element={<DashboardPage />} />
        <Route path="extensions"  element={<ExtensionsPage />} />
        <Route path="queues"      element={<QueuesPage />} />
        <Route path="ivr"         element={<IvrPage />} />
        <Route path="cdr"         element={<CdrPage />} />
        <Route path="recordings"  element={<RecordingsPage />} />
        <Route path="users"       element={<UsersPage />} />
        <Route path="tenants"     element={
          <RequireSuper><TenantsPage /></RequireSuper>
        } />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
