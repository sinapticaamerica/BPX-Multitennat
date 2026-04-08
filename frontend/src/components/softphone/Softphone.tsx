/**
 * Softphone WebRTC flotante.
 * Se monta en Layout y persiste durante toda la sesión.
 * Minimizable, con llamadas múltiples (lista de tabs).
 */
import { useState, useEffect } from 'react'
import {
  Phone, PhoneOff, PhoneMissed, Mic, MicOff,
  PauseCircle, PlayCircle, ChevronDown, ChevronUp,
  Delete, ArrowRightFromLine, Settings
} from 'lucide-react'
import clsx from 'clsx'
import { useSoftphoneStore, SipStatus } from '@/stores/softphone'
import { useAuthStore } from '@/stores/auth'
import type { SipCallInfo } from '@/lib/sip'
import SoftphoneSetup from './SoftphoneSetup'

// Formatea segundos → MM:SS
function fmtDur(s: number) {
  return `${String(Math.floor(s / 60)).padStart(2,'0')}:${String(s % 60).padStart(2,'0')}`
}

const statusColors: Record<SipStatus, string> = {
  disconnected: 'bg-slate-500',
  connecting:   'bg-warning animate-pulse',
  registered:   'bg-success',
  error:        'bg-danger',
}
const statusLabels: Record<SipStatus, string> = {
  disconnected: 'Desconectado',
  connecting:   'Conectando...',
  registered:   'Registrado',
  error:        'Error',
}

const DTMF_KEYS = [
  ['1','2','3'],
  ['4','5','6'],
  ['7','8','9'],
  ['*','0','#'],
]

export default function Softphone() {
  const {
    status, calls, activeCallId, muted, minimized,
    answer, hangup, toggleHold, toggleMute, sendDtmf,
    setMinimized
  } = useSoftphoneStore()

  const [showSetup,    setShowSetup]    = useState(false)
  const [showDialpad,  setShowDialpad]  = useState(false)
  const [dialTarget,   setDialTarget]   = useState('')
  const [showTransfer, setShowTransfer] = useState(false)
  const [transferTarget, setTransferTarget] = useState('')

  const user   = useAuthStore(s => s.user)
  const realm  = import.meta.env.VITE_SIP_REALM || 'pbx.local'

  const activeCall = calls.find(c => c.id === activeCallId) ?? calls[0]
  const incomingCall = calls.find(c => c.state === 'ringing_in')

  // Notificación de llamada entrante
  useEffect(() => {
    if (!incomingCall) return
    if (!('Notification' in window)) return
    if (Notification.permission === 'granted') {
      new Notification('Llamada entrante', {
        body: incomingCall.displayName || incomingCall.remoteUri,
        icon: '/pbx-icon.svg'
      })
    } else if (Notification.permission !== 'denied') {
      Notification.requestPermission()
    }
  }, [incomingCall?.id])

  // Solicitar permiso de mic al montar
  useEffect(() => {
    navigator.mediaDevices?.getUserMedia({ audio: true }).catch(() => {})
  }, [])

  const { call: sipCall, transfer, disconnect } = useSoftphoneStore()

  const handleDial = () => {
    if (!dialTarget.trim()) return
    sipCall(dialTarget.trim(), realm)
    setDialTarget('')
    setShowDialpad(false)
  }

  const handleTransfer = () => {
    if (!transferTarget.trim() || !activeCallId) return
    transfer(transferTarget.trim(), realm)
    setTransferTarget('')
    setShowTransfer(false)
  }

  return (
    <>
      {/* Floating panel — esquina inferior derecha */}
      <div className={clsx(
        'fixed bottom-4 right-4 z-50 w-72 card shadow-2xl border-navy-400/30 transition-all',
        minimized && 'w-52'
      )}>
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-navy-500/40">
          <div className="flex items-center gap-2">
            <span className={clsx('w-2 h-2 rounded-full', statusColors[status])} />
            <span className="text-xs font-medium text-slate-300">{statusLabels[status]}</span>
            {calls.length > 0 && (
              <span className="badge bg-brand/20 text-brand text-[10px]">{calls.length}</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setShowSetup(true)}
              className="p-1 rounded hover:bg-navy-500/60 text-slate-500 hover:text-slate-300 transition">
              <Settings size={12} />
            </button>
            <button onClick={() => setMinimized(!minimized)}
              className="p-1 rounded hover:bg-navy-500/60 text-slate-500 hover:text-slate-300 transition">
              {minimized ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>
        </div>

        {!minimized && (
          <>
            {/* ─── Incoming call banner ─────────────────────────────── */}
            {incomingCall && (
              <div className="px-3 py-3 bg-brand/5 border-b border-brand/20 animate-fade-in">
                <p className="text-xs text-slate-400 mb-0.5">Llamada entrante</p>
                <p className="font-semibold text-white text-sm truncate">
                  {incomingCall.displayName || incomingCall.remoteUri}
                </p>
                <div className="flex gap-2 mt-2">
                  <button onClick={() => answer(incomingCall.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg
                               bg-success/15 border border-success/30 text-success text-xs font-medium
                               hover:bg-success/25 transition">
                    <Phone size={13} /> Contestar
                  </button>
                  <button onClick={() => hangup(incomingCall.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg
                               bg-danger/15 border border-danger/30 text-danger text-xs font-medium
                               hover:bg-danger/25 transition">
                    <PhoneOff size={13} /> Rechazar
                  </button>
                </div>
              </div>
            )}

            {/* ─── Active call ──────────────────────────────────────── */}
            {activeCall && activeCall.state !== 'ringing_in' && (
              <div className="px-3 py-3 border-b border-navy-500/40">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <p className="font-semibold text-white text-sm truncate max-w-[150px]">
                      {activeCall.displayName || activeCall.remoteUri}
                    </p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {activeCall.state === 'in_call' ? fmtDur(activeCall.duration)
                        : activeCall.state === 'ringing_out' ? 'Llamando...'
                        : activeCall.state === 'on_hold' ? '⏸ En espera'
                        : activeCall.state}
                    </p>
                  </div>
                  {/* Waveform indicator during call */}
                  {activeCall.state === 'in_call' && (
                    <div className="flex items-end gap-0.5 h-5">
                      {[3,5,8,6,4,7,5].map((h, i) => (
                        <div key={i} className="w-1 bg-brand rounded-full animate-pulse"
                          style={{ height: h * 2 + 'px', animationDelay: `${i * 0.1}s` }} />
                      ))}
                    </div>
                  )}
                </div>

                {/* Call controls */}
                <div className="flex items-center gap-2">
                  <button onClick={toggleMute}
                    className={clsx('flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-medium transition',
                      muted
                        ? 'bg-danger/15 border border-danger/30 text-danger hover:bg-danger/25'
                        : 'bg-navy-800/80 border border-navy-500/40 text-slate-300 hover:bg-navy-600/60'
                    )}>
                    {muted ? <MicOff size={12} /> : <Mic size={12} />}
                    {muted ? 'Mutear' : 'Mic'}
                  </button>

                  <button onClick={() => toggleHold(activeCall.id)}
                    className={clsx('flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-medium transition',
                      activeCall.state === 'on_hold'
                        ? 'bg-warning/15 border border-warning/30 text-warning hover:bg-warning/25'
                        : 'bg-navy-800/80 border border-navy-500/40 text-slate-300 hover:bg-navy-600/60'
                    )}>
                    {activeCall.state === 'on_hold'
                      ? <><PlayCircle size={12} /> Reanudar</>
                      : <><PauseCircle size={12} /> Hold</>
                    }
                  </button>

                  <button onClick={() => setShowTransfer(t => !t)}
                    className="p-1.5 rounded-lg bg-navy-800/80 border border-navy-500/40 text-slate-400
                               hover:text-white hover:bg-navy-600/60 transition">
                    <ArrowRightFromLine size={13} />
                  </button>

                  <button onClick={() => hangup(activeCall.id)}
                    className="p-1.5 rounded-lg bg-danger/15 border border-danger/30 text-danger
                               hover:bg-danger/25 transition">
                    <PhoneOff size={13} />
                  </button>
                </div>

                {/* Transfer input */}
                {showTransfer && (
                  <div className="mt-2 flex gap-1 animate-slide-down">
                    <input value={transferTarget} onChange={e => setTransferTarget(e.target.value)}
                      className="input text-xs flex-1 py-1.5" placeholder="Ext. o número" />
                    <button onClick={handleTransfer} className="btn-primary text-xs py-1.5 px-2">
                      Transferir
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ─── Multiple calls list ──────────────────────────────── */}
            {calls.length > 1 && (
              <div className="px-3 py-2 border-b border-navy-500/40 space-y-1">
                <p className="text-[10px] text-slate-500 uppercase tracking-wider">Otras llamadas</p>
                {calls.filter(c => c.id !== activeCall?.id).map(c => (
                  <div key={c.id} className="flex items-center justify-between">
                    <span className="text-xs text-slate-400 truncate max-w-[140px]">
                      {c.displayName || c.remoteUri}
                    </span>
                    <button onClick={() => hangup(c.id)}
                      className="p-1 rounded text-danger hover:bg-danger/10 transition">
                      <PhoneMissed size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* ─── Dialpad ─────────────────────────────────────────── */}
            <div className="px-3 py-3">
              {!showDialpad ? (
                <div className="flex gap-2">
                  <button onClick={() => setShowDialpad(true)}
                    className="flex-1 btn-primary text-xs py-2 justify-center">
                    <Phone size={13} /> Marcar
                  </button>
                  {status === 'registered' && (
                    <button onClick={() => disconnect()}
                      className="btn-secondary text-xs py-2 px-2">
                      <PhoneOff size={13} />
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2 animate-slide-down">
                  {/* Display */}
                  <div className="flex items-center gap-1">
                    <input
                      value={dialTarget}
                      onChange={e => setDialTarget(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleDial()}
                      className="input text-center font-mono text-lg flex-1 py-1.5 tracking-widest"
                      placeholder="Número"
                      autoFocus
                    />
                    <button onClick={() => setDialTarget(d => d.slice(0,-1))}
                      className="p-2 text-slate-400 hover:text-white transition">
                      <Delete size={15} />
                    </button>
                  </div>

                  {/* Keys */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {DTMF_KEYS.flat().map(key => (
                      <button
                        key={key}
                        onClick={() => {
                          setDialTarget(d => d + key)
                          // Si hay llamada activa, enviar DTMF directamente
                          if (activeCall?.state === 'in_call') sendDtmf(key)
                        }}
                        className="h-10 rounded-lg bg-navy-800/80 border border-navy-500/30
                                   text-white font-display font-semibold text-base
                                   hover:bg-navy-600/60 hover:border-brand/30 transition active:scale-95"
                      >
                        {key}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <button onClick={handleDial}
                      className="flex-1 btn-primary py-2 justify-center text-sm">
                      <Phone size={14} /> Llamar
                    </button>
                    <button onClick={() => setShowDialpad(false)}
                      className="btn-secondary text-xs py-2 px-3">
                      ✕
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <SoftphoneSetup open={showSetup} onClose={() => setShowSetup(false)} />
    </>
  )
}
