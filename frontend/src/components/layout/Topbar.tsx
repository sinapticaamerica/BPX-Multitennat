import { useLocation } from 'react-router-dom'
import { Bell, Wifi, WifiOff, Phone, PhoneOff, Mic, MicOff, PauseCircle } from 'lucide-react'
import { useState, useEffect } from 'react'
import { wsClient } from '@/lib/ws'
import { useSoftphoneStore } from '@/stores/softphone'
import clsx from 'clsx'

const titles: Record<string, string> = {
  '/dashboard':  'Dashboard',
  '/extensions': 'Extensiones',
  '/queues':     'Colas de llamadas',
  '/ivr':        'Menús IVR',
  '/cdr':        'Registros de llamadas',
  '/recordings': 'Grabaciones',
  '/users':      'Usuarios',
  '/tenants':    'Tenants',
  '/analytics':  'Analytics',
  '/phonebook':  'Agenda',
  '/schedules':  'Horarios',
}

function fmtDur(s: number) {
  return `${String(Math.floor(s / 60)).padStart(2,'0')}:${String(s % 60).padStart(2,'0')}`
}

export default function Topbar() {
  const { pathname } = useLocation()
  const [wsConnected, setWsConnected] = useState(false)
  const title = titles[pathname] || 'PBX'

  const calls        = useSoftphoneStore(s => s.calls)
  const activeCallId = useSoftphoneStore(s => s.activeCallId)
  const muted        = useSoftphoneStore(s => s.muted)
  const hangup       = useSoftphoneStore(s => s.hangup)
  const toggleMute   = useSoftphoneStore(s => s.toggleMute)
  const toggleHold   = useSoftphoneStore(s => s.toggleHold)
  const setMinimized = useSoftphoneStore(s => s.setMinimized)

  const activeCall = calls.find(c => c.id === activeCallId) ?? calls[0]
  const isInCall   = activeCall?.state === 'in_call' || activeCall?.state === 'on_hold'

  useEffect(() => {
    const unsub = wsClient.on('connected', () => setWsConnected(true))
    return unsub
  }, [])

  return (
    <header className={clsx(
      'px-6 flex items-center justify-between border-b border-navy-600/40 bg-navy-800 flex-shrink-0 transition-all',
      isInCall ? 'h-auto py-2 gap-4' : 'h-14'
    )}>
      <h1 className="font-display text-lg font-semibold text-white tracking-wide whitespace-nowrap">
        {title}
      </h1>

      {/* ── Active call banner ─────────────────────────────────── */}
      {isInCall && activeCall && (
        <div className="flex items-center gap-3 flex-1 mx-4 px-4 py-2 rounded-xl
                        bg-brand/8 border border-brand/20 animate-fade-in">
          {/* Waveform animation */}
          <div className="flex items-end gap-0.5 h-4 flex-shrink-0">
            {[2,4,6,5,3,6,4].map((h, i) => (
              <div key={i} className="w-0.5 bg-brand rounded-full animate-pulse"
                style={{ height: h * 2 + 'px', animationDelay: `${i * 0.1}s` }} />
            ))}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {activeCall.displayName || activeCall.remoteUri}
            </p>
            <p className="text-[11px] text-brand font-mono">
              {activeCall.state === 'on_hold' ? '⏸ En espera' : fmtDur(activeCall.duration)}
            </p>
          </div>

          {/* Quick controls */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleMute}
              title={muted ? 'Activar micrófono' : 'Silenciar'}
              className={clsx(
                'flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition',
                muted
                  ? 'bg-danger/20 border border-danger/30 text-danger'
                  : 'bg-navy-700/80 border border-navy-500/40 text-slate-300 hover:bg-navy-600/60'
              )}
            >
              {muted ? <MicOff size={12} /> : <Mic size={12} />}
              <span className="hidden sm:inline">{muted ? 'Mute' : 'Mic'}</span>
            </button>

            <button
              onClick={() => toggleHold(activeCall.id)}
              title={activeCall.state === 'on_hold' ? 'Reanudar' : 'Poner en espera'}
              className={clsx(
                'flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition',
                activeCall.state === 'on_hold'
                  ? 'bg-warning/20 border border-warning/30 text-warning'
                  : 'bg-navy-700/80 border border-navy-500/40 text-slate-300 hover:bg-navy-600/60'
              )}
            >
              <PauseCircle size={12} />
              <span className="hidden sm:inline">Hold</span>
            </button>

            <button
              onClick={() => hangup(activeCall.id)}
              title="Colgar"
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium
                         bg-danger/15 border border-danger/30 text-danger hover:bg-danger/25 transition"
            >
              <PhoneOff size={12} />
              <span className="hidden sm:inline">Colgar</span>
            </button>
          </div>
        </div>
      )}

      {/* ── Ringing indicator ─────────────────────────────────── */}
      {calls.some(c => c.state === 'ringing_in') && !isInCall && (
        <div
          onClick={() => setMinimized(false)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-success/10 border border-success/30
                     text-success text-xs font-medium cursor-pointer hover:bg-success/20 transition animate-pulse"
        >
          <Phone size={13} />
          Llamada entrante — click para contestar
        </div>
      )}

      <div className="flex items-center gap-3 flex-shrink-0">
        {/* WS status */}
        <span className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500">
          {wsConnected
            ? <><Wifi size={13} className="text-success" /> En vivo</>
            : <><WifiOff size={13} className="text-slate-600" /> Sin WS</>
          }
        </span>

        <button className="relative p-1.5 rounded-lg hover:bg-navy-600/60 transition">
          <Bell size={17} className="text-slate-400" />
        </button>
      </div>
    </header>
  )
}
