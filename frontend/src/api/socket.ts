import type { ClientMessage, ServerMessage } from '../protocol'
import { wsUrl } from './config'
import type { Connection, ConnectionHandlers } from './types'

const CLOSE_INVALID_SESSION = 4004
const CLOSE_REMOVED = 4001

/**
 * WebSocket with automatic reconnect (exponential backoff + jitter).
 * Reconnects on network loss, tab resume and `online` events.
 */
export function connectSocket(code: string, token: string, h: ConnectionHandlers): Connection {
  let ws: WebSocket | null = null
  let attempt = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let closedByUser = false
  let everOpened = false

  const url = wsUrl(`/ws/${encodeURIComponent(code)}?token=${encodeURIComponent(token)}`)

  function schedule() {
    if (closedByUser || timer) return
    const base = Math.min(8000, 400 * 2 ** attempt)
    const delay = base * (0.7 + Math.random() * 0.6)
    attempt++
    h.onStatus(everOpened ? 'reconnecting' : 'connecting')
    timer = setTimeout(() => {
      timer = null
      open()
    }, delay)
  }

  function open() {
    if (closedByUser) return
    h.onStatus(everOpened ? 'reconnecting' : 'connecting')
    let sock: WebSocket
    try {
      sock = new WebSocket(url)
    } catch {
      schedule()
      return
    }
    ws = sock
    sock.onopen = () => {
      attempt = 0
      everOpened = true
      h.onStatus('open')
    }
    sock.onmessage = (ev) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage
      } catch {
        return
      }
      // Latency probe: echo right away (the server halves the RTT to compensate reaction games), never store it.
      if (msg.type === 'ping') {
        if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: 'pong', t: msg.t }))
        return
      }
      h.onMessage(msg)
    }
    sock.onclose = (ev) => {
      if (ws === sock) ws = null
      if (closedByUser) return
      if (ev.code === CLOSE_INVALID_SESSION) {
        closedByUser = true
        h.onStatus('closed')
        h.onFatal('invalid_session')
        return
      }
      if (ev.code === CLOSE_REMOVED) {
        closedByUser = true
        h.onStatus('closed')
        h.onFatal('removed')
        return
      }
      schedule()
    }
    sock.onerror = () => {
      /* onclose follows */
    }
  }

  const kick = () => {
    if (closedByUser) return
    if (!ws || ws.readyState === WebSocket.CLOSED) {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      attempt = 0
      open()
    }
  }
  const onVisible = () => document.visibilityState === 'visible' && kick()
  window.addEventListener('online', kick)
  document.addEventListener('visibilitychange', onVisible)

  open()

  return {
    send(msg: ClientMessage) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg))
        return true
      }
      return false
    },
    close() {
      closedByUser = true
      if (timer) clearTimeout(timer)
      window.removeEventListener('online', kick)
      document.removeEventListener('visibilitychange', onVisible)
      ws?.close(1000)
      ws = null
    },
  }
}
