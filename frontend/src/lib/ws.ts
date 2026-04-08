type Handler = (data: unknown) => void

class WsClient {
  private ws: WebSocket | null = null
  private handlers = new Map<string, Set<Handler>>()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private token = ''

  connect(token: string) {
    this.token = token
    this.open()
  }

  private open() {
    if (this.ws?.readyState === WebSocket.OPEN) return

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const host  = window.location.host
    this.ws = new WebSocket(`${proto}://${host}/ws?token=${this.token}`)

    this.ws.onmessage = (e) => {
      try {
        const { event, data } = JSON.parse(e.data)
        this.handlers.get(event)?.forEach(h => h(data))
        this.handlers.get('*')?.forEach(h => h({ event, data }))
      } catch { /* ignore */ }
    }

    this.ws.onclose = () => {
      this.reconnectTimer = setTimeout(() => this.open(), 3000)
    }
  }

  on(event: string, handler: Handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set())
    this.handlers.get(event)!.add(handler)
    return () => this.handlers.get(event)?.delete(handler)
  }

  disconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.ws?.close()
    this.ws = null
    this.handlers.clear()
  }
}

export const wsClient = new WsClient()
