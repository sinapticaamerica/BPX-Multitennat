import { Outlet } from 'react-router-dom'
import { useEffect } from 'react'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import Softphone from '@/components/softphone/Softphone'
import { useAuthStore } from '@/stores/auth'
import { wsClient } from '@/lib/ws'

export default function Layout() {
  const token = useAuthStore(s => s.token)

  useEffect(() => {
    if (token) wsClient.connect(token)
    return () => wsClient.disconnect()
  }, [token])

  return (
    <div className="flex h-screen overflow-hidden bg-navy-900">
      <Sidebar />
      <div className="flex flex-col flex-1 overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>

      {/* Softphone WebRTC flotante — persiste en toda la sesión */}
      <Softphone />
    </div>
  )
}
