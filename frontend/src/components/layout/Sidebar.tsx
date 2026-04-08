import { NavLink } from 'react-router-dom'
import { useState } from 'react'
import { useAuthStore } from '@/stores/auth'
import { useSoftphoneStore } from '@/stores/softphone'
import {
  LayoutDashboard, Phone, Users, GitBranch,
  PhoneCall, Mic, UserCog, Building2, LogOut,
  PhoneOutgoing, Settings
} from 'lucide-react'
import clsx from 'clsx'
import SoftphoneSetup from '@/components/softphone/SoftphoneSetup'

const navItems = [
  { to: '/dashboard',  label: 'Dashboard',   icon: LayoutDashboard },
  { to: '/extensions', label: 'Extensiones', icon: Phone },
  { to: '/queues',     label: 'Colas',        icon: Users },
  { to: '/ivr',        label: 'IVR',          icon: GitBranch },
  { to: '/cdr',        label: 'CDR',          icon: PhoneCall },
  { to: '/recordings', label: 'Grabaciones',  icon: Mic },
  { to: '/users',      label: 'Usuarios',     icon: UserCog },
]

const statusDot: Record<string, string> = {
  disconnected: 'bg-slate-500',
  connecting:   'bg-warning animate-pulse',
  registered:   'bg-success',
  error:        'bg-danger',
}

export default function Sidebar() {
  const user    = useAuthStore(s => s.user)
  const logout  = useAuthStore(s => s.logout)
  const isSuper = user?.role === 'superadmin'

  const sipStatus  = useSoftphoneStore(s => s.status)
  const sipCalls   = useSoftphoneStore(s => s.calls)
  const setMinimized = useSoftphoneStore(s => s.setMinimized)
  const minimized    = useSoftphoneStore(s => s.minimized)
  const [showSetup, setShowSetup] = useState(false)

  return (
    <aside className="w-60 flex-shrink-0 bg-navy-800 border-r border-navy-600/40
                      flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-navy-600/40">
        <span className="font-display text-xl font-bold text-white tracking-wide">
          PBX<span className="text-brand">Multi</span>
        </span>
        {user?.tenantSlug && (
          <p className="text-xs text-slate-500 mt-0.5 truncate">{user.tenantSlug}</p>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              clsx('sidebar-link', isActive && 'active')
            }
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}

        {isSuper && (
          <>
            <div className="pt-3 pb-1 px-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">
                Superadmin
              </p>
            </div>
            <NavLink
              to="/tenants"
              className={({ isActive }) =>
                clsx('sidebar-link', isActive && 'active')
              }
            >
              <Building2 size={16} />
              Tenants
            </NavLink>
          </>
        )}
      </nav>

      {/* ── Softphone widget ───────────────────────────────────── */}
      <div className="px-3 py-3 border-t border-navy-600/40">
        <div className="rounded-xl bg-navy-900/60 border border-navy-500/40 p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className={clsx('w-2 h-2 rounded-full flex-shrink-0', statusDot[sipStatus])} />
              <span className="text-xs font-medium text-slate-300">Webphone</span>
              {sipCalls.length > 0 && (
                <span className="badge bg-brand/20 text-brand text-[10px] animate-pulse">
                  {sipCalls.length} activa{sipCalls.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <button
              onClick={() => setShowSetup(true)}
              className="p-1 rounded hover:bg-navy-600/60 text-slate-500 hover:text-slate-300 transition"
              title="Configurar SIP"
            >
              <Settings size={12} />
            </button>
          </div>

          <button
            onClick={() => setMinimized(!minimized)}
            className={clsx(
              'w-full flex items-center justify-center gap-2 py-1.5 rounded-lg text-xs font-medium transition',
              sipStatus === 'registered'
                ? 'bg-brand/15 border border-brand/30 text-brand hover:bg-brand/25'
                : 'bg-navy-700/60 border border-navy-500/40 text-slate-500 hover:text-slate-300'
            )}
          >
            <PhoneOutgoing size={12} />
            {minimized ? 'Mostrar teléfono' : 'Ocultar teléfono'}
          </button>
        </div>
      </div>

      {/* User + logout */}
      <div className="px-3 py-3 border-t border-navy-600/40">
        <div className="flex items-center gap-3 px-2 mb-2">
          <div className="w-7 h-7 rounded-full bg-brand/20 flex items-center justify-center
                          text-brand text-xs font-bold">
            {user?.email?.[0]?.toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">{user?.email}</p>
            <p className="text-[10px] text-slate-500 capitalize">{user?.role?.replace('_', ' ')}</p>
          </div>
        </div>
        <button
          onClick={() => logout()}
          className="sidebar-link w-full text-slate-500 hover:text-danger"
        >
          <LogOut size={15} />
          Cerrar sesión
        </button>
      </div>

      <SoftphoneSetup open={showSetup} onClose={() => setShowSetup(false)} />
    </aside>
  )
}
