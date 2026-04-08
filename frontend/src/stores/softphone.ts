import { create } from 'zustand'
import { sipClient, SipCallInfo } from '@/lib/sip'

export type SipStatus = 'disconnected' | 'connecting' | 'registered' | 'error'

interface SoftphoneState {
  status:      SipStatus
  calls:       SipCallInfo[]
  activeCallId: string | null
  muted:       boolean
  minimized:   boolean

  // Actions
  connect:    (ext: string, pass: string, wsUrl: string, realm: string, name: string) => void
  disconnect: () => void
  call:       (target: string, realm: string) => void
  answer:     (callId: string) => void
  hangup:     (callId: string) => void
  toggleHold: (callId: string) => void
  toggleMute: () => void
  sendDtmf:   (tone: string) => void
  transfer:   (target: string, realm: string) => void
  setMinimized: (v: boolean) => void
  _syncCalls: () => void
}

export const useSoftphoneStore = create<SoftphoneState>((set, get) => {
  // Registrar eventos del cliente SIP
  sipClient.on('registered',         () => set({ status: 'registered' }))
  sipClient.on('unregistered',       () => set({ status: 'disconnected' }))
  sipClient.on('registrationFailed', () => set({ status: 'error' }))
  sipClient.on('callIncoming',       () => get()._syncCalls())
  sipClient.on('callAccepted',       () => get()._syncCalls())
  sipClient.on('holdChange',         () => get()._syncCalls())
  sipClient.on('callEnded', (call) => {
    get()._syncCalls()
    if (get().activeCallId === call.id) set({ activeCallId: null })
  })
  sipClient.on('callFailed', () => get()._syncCalls())

  return {
    status:       'disconnected',
    calls:        [],
    activeCallId: null,
    muted:        false,
    minimized:    false,

    connect: (ext, pass, wsUrl, realm, name) => {
      set({ status: 'connecting' })
      sipClient.connect({ extension: ext, sipPassword: pass, wsUrl, realm, displayName: name })
    },

    disconnect: () => {
      sipClient.disconnect()
      set({ status: 'disconnected', calls: [], activeCallId: null })
    },

    call: (target, realm) => {
      sipClient.call(target, realm)
      get()._syncCalls()
    },

    answer: (callId) => {
      sipClient.answer(callId)
      set({ activeCallId: callId })
    },

    hangup: (callId) => {
      sipClient.hangup(callId)
    },

    toggleHold: (callId) => {
      sipClient.toggleHold(callId)
    },

    toggleMute: () => {
      const { muted, activeCallId } = get()
      if (activeCallId) sipClient.setMute(activeCallId, !muted)
      set({ muted: !muted })
    },

    sendDtmf: (tone) => {
      const { activeCallId } = get()
      if (activeCallId) sipClient.sendDtmf(activeCallId, tone)
    },

    transfer: (target, realm) => {
      const { activeCallId } = get()
      if (activeCallId) sipClient.transfer(activeCallId, target, realm)
    },

    setMinimized: (v) => set({ minimized: v }),

    _syncCalls: () => {
      const calls = sipClient.getActiveCalls()
      set({ calls })
      if (calls.length === 1 && !get().activeCallId) {
        set({ activeCallId: calls[0].id })
      }
    }
  }
})
