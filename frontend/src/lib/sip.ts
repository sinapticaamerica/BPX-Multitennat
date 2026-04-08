/**
 * Wrapper sobre JsSIP para manejo del softphone WebRTC.
 * Usa el transporte WebSocket de Asterisk (puerto 8088/wss).
 *
 * Flujo:
 *  1. useSoftphone() llama connect(extension, sipPassword, wsUrl, realm)
 *  2. JsSIP registra el UA contra Asterisk vía WSS
 *  3. Los eventos llaman los callbacks que actualiza el store Zustand
 */
import JsSIP from 'jssip'

export type CallState =
  | 'idle'
  | 'ringing_in'
  | 'ringing_out'
  | 'in_call'
  | 'on_hold'
  | 'ended'

export interface SipCallInfo {
  id:         string
  state:      CallState
  remoteUri:  string
  displayName: string
  duration:   number       // segundos, actualizado por timer
  direction:  'inbound' | 'outbound'
  session?:   JsSIP.RTCSession
}

type SipEventMap = {
  registered:    () => void
  unregistered:  () => void
  registrationFailed: (cause: string) => void
  callIncoming:  (call: SipCallInfo) => void
  callAccepted:  (call: SipCallInfo) => void
  callEnded:     (call: SipCallInfo) => void
  callFailed:    (call: SipCallInfo, cause: string) => void
  holdChange:    (call: SipCallInfo) => void
}

class SipClient {
  private ua:       JsSIP.UA | null = null
  private handlers: Partial<{ [K in keyof SipEventMap]: SipEventMap[K][] }> = {}
  private activeCalls = new Map<string, SipCallInfo>()
  private remoteAudio: HTMLAudioElement | null = null

  /** Inicializa y registra el UA */
  connect(config: {
    extension:   string
    sipPassword: string
    wsUrl:       string   // wss://pbx.host:8089/ws
    realm:       string   // pbx.local
    displayName: string
  }) {
    if (this.ua) this.disconnect()

    // En producción usar wss:// — en dev puede ser ws://
    const socket = new JsSIP.WebSocketInterface(config.wsUrl)

    this.ua = new JsSIP.UA({
      sockets:      [socket],
      uri:          `sip:${config.extension}@${config.realm}`,
      password:     config.sipPassword,
      display_name: config.displayName,
      register:     true,
      // Desactivar logs en producción
      log: { builtinEnabled: false }
    })

    this.ua.on('registered',         () => this.emit('registered'))
    this.ua.on('unregistered',       () => this.emit('unregistered'))
    this.ua.on('registrationFailed', (e: { cause: string }) =>
      this.emit('registrationFailed', e.cause)
    )

    this.ua.on('newRTCSession', (data: { session: JsSIP.RTCSession; originator: string }) => {
      this.handleNewSession(data.session, data.originator)
    })

    this.ua.start()

    // Elemento de audio para reproducir el stream remoto
    if (!this.remoteAudio) {
      this.remoteAudio = document.createElement('audio')
      this.remoteAudio.autoplay = true
      document.body.appendChild(this.remoteAudio)
    }
  }

  disconnect() {
    this.ua?.stop()
    this.ua = null
    this.activeCalls.clear()
    if (this.remoteAudio) {
      this.remoteAudio.remove()
      this.remoteAudio = null
    }
  }

  /** Originar una llamada saliente */
  call(target: string, realm: string) {
    if (!this.ua) throw new Error('SIP no conectado')

    const options: JsSIP.RTCSession.ConnectOptions = {
      mediaConstraints: { audio: true, video: false },
      pcConfig: {
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
      }
    }

    this.ua.call(`sip:${target}@${realm}`, options)
  }

  /** Responder llamada entrante */
  answer(callId: string) {
    const info = this.activeCalls.get(callId)
    if (!info?.session) return
    info.session.answer({
      mediaConstraints: { audio: true, video: false },
      pcConfig: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
    })
  }

  /** Colgar */
  hangup(callId: string) {
    const info = this.activeCalls.get(callId)
    if (!info?.session) return
    try {
      if (info.session.isEstablished()) {
        info.session.terminate()
      } else {
        info.session.terminate({ status_code: 486 })
      }
    } catch { /* ya colgado */ }
  }

  /** Hold / Unhold */
  toggleHold(callId: string) {
    const info = this.activeCalls.get(callId)
    if (!info?.session) return
    if (info.state === 'on_hold') {
      info.session.unhold()
      info.state = 'in_call'
    } else {
      info.session.hold()
      info.state = 'on_hold'
    }
    this.activeCalls.set(callId, { ...info })
    this.emit('holdChange', { ...info })
  }

  /** Transferencia ciega (blind transfer) */
  transfer(callId: string, target: string, realm: string) {
    const info = this.activeCalls.get(callId)
    if (!info?.session) return
    info.session.refer(`sip:${target}@${realm}`)
  }

  /** DTMF */
  sendDtmf(callId: string, tone: string) {
    const info = this.activeCalls.get(callId)
    info?.session?.sendDTMF(tone)
  }

  /** Mute / Unmute local mic */
  setMute(callId: string, muted: boolean) {
    const info = this.activeCalls.get(callId)
    if (!info?.session) return
    const pc = (info.session as unknown as { connection: RTCPeerConnection }).connection
    pc?.getSenders().forEach(s => {
      if (s.track?.kind === 'audio') s.track.enabled = !muted
    })
  }

  // ─── Privado ───────────────────────────────────────────────────────────────

  private handleNewSession(session: JsSIP.RTCSession, originator: string) {
    const callId     = session.id
    const isInbound  = originator === 'remote'
    const remoteUri  = session.remote_identity?.uri?.toString() ?? ''
    const displayName = session.remote_identity?.display_name ?? remoteUri

    const info: SipCallInfo = {
      id: callId,
      state: isInbound ? 'ringing_in' : 'ringing_out',
      remoteUri,
      displayName,
      duration: 0,
      direction: isInbound ? 'inbound' : 'outbound',
      session
    }
    this.activeCalls.set(callId, info)

    // Timer de duración
    let timer: ReturnType<typeof setInterval> | null = null

    session.on('accepted', () => {
      info.state = 'in_call'
      this.activeCalls.set(callId, { ...info })
      this.emit('callAccepted', { ...info })

      timer = setInterval(() => {
        info.duration++
        this.activeCalls.set(callId, { ...info })
      }, 1000)
    })

    session.on('ended', () => {
      if (timer) clearInterval(timer)
      info.state = 'ended'
      this.emit('callEnded', { ...info })
      this.activeCalls.delete(callId)
    })

    session.on('failed', (e: { cause: string }) => {
      if (timer) clearInterval(timer)
      info.state = 'ended'
      this.emit('callFailed', { ...info }, e.cause)
      this.activeCalls.delete(callId)
    })

    // Conectar audio remoto
    session.on('peerconnection', (data: { peerconnection: RTCPeerConnection }) => {
      data.peerconnection.addEventListener('track', (e) => {
        if (e.track.kind === 'audio' && this.remoteAudio) {
          this.remoteAudio.srcObject = e.streams[0]
        }
      })
    })

    if (isInbound) {
      this.emit('callIncoming', { ...info })
    }
  }

  on<K extends keyof SipEventMap>(event: K, handler: SipEventMap[K]) {
    if (!this.handlers[event]) (this.handlers[event] as SipEventMap[K][]) = []
    ;(this.handlers[event] as SipEventMap[K][]).push(handler)
    return () => {
      this.handlers[event] = (this.handlers[event] as SipEventMap[K][]).filter(h => h !== handler) as typeof this.handlers[K]
    }
  }

  private emit<K extends keyof SipEventMap>(event: K, ...args: Parameters<SipEventMap[K]>) {
    ;(this.handlers[event] as ((...a: Parameters<SipEventMap[K]>) => void)[] | undefined)
      ?.forEach(h => h(...args))
  }

  getActiveCalls(): SipCallInfo[] {
    return [...this.activeCalls.values()]
  }
}

export const sipClient = new SipClient()
