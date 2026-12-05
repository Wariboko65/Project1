import { useCallback, useEffect, useRef, useState } from 'react'
import { loadSeen } from '../game/seen'
import type { ClientMsg, Difficulty, RoomMode, RoomView, ServerMsg } from '../shared/protocol'

export type OnlineIntent =
  | { kind: 'create'; mode: RoomMode; name: string; difficulty?: Difficulty; display?: boolean }
  | { kind: 'join'; code: string; name: string; display?: boolean }
  | { kind: 'resume'; code: string; token: string }

export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'failed' | 'closed'

const SESSION_KEY = 'wta.session.v1'

export interface StoredSession {
  code: string
  token: string
  mode: RoomMode
  /** This device is showing the room on a TV. */
  display?: boolean
}

export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as StoredSession) : null
  } catch {
    return null
  }
}

function saveSession(s: StoredSession | null) {
  try {
    if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s))
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

export function serverUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined
  if (configured) return configured.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws'
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
}

/** The game server's web address (same site unless VITE_SERVER_URL is set). */
export function serverHttpUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined
  return (configured || location.origin).replace(/\/$/, '')
}

/**
 * Free hosting plans put the server to sleep when idle. Poke it as soon as the
 * app opens so it's awake by the time someone taps "Quick play" or "With friends".
 */
export function wakeServer() {
  try {
    void fetch(`${serverHttpUrl()}/health`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {})
  } catch {
    /* ignore */
  }
}

/** Opening this on a TV shows the room on the big screen. */
export function tvLink(code: string): string {
  return inviteLink(code).replace('?room=', '?tv=')
}

export function inviteLink(code: string): string {
  const base = (import.meta.env.VITE_PUBLIC_URL as string | undefined) ?? `${location.origin}${location.pathname}`
  return `${base.replace(/\/$/, '')}/?room=${code}`
}

/**
 * One live connection to a game room. Sends the intent once, then keeps the
 * session alive across network blips by resuming with the stored token.
 */
export function useRoom(intent: OnlineIntent) {
  const [view, setView] = useState<RoomView | null>(null)
  const [status, setStatus] = useState<ConnStatus>('connecting')
  const [error, setError] = useState<{ message: string; fatal: boolean } | null>(null)
  const [waking, setWaking] = useState(false)
  const ws = useRef<WebSocket | null>(null)
  const session = useRef<StoredSession | null>(intent.kind === 'resume' ? { code: intent.code, token: intent.token, mode: 'party' } : null)
  const offset = useRef(0)
  const everOpened = useRef(false)
  const stopped = useRef(false)

  useEffect(() => {
    stopped.current = false
    let attempt = 0
    let retry = 0
    let openTimer = 0
    const startedAt = Date.now()
    // Solo play falls back to offline quickly; rooms wait for a sleeping server to wake up.
    const patient = !(intent.kind === 'create' && intent.mode === 'solo')
    const PATIENCE_MS = 75_000

    const connect = () => {
      if (stopped.current) return
      let socket: WebSocket
      try {
        socket = new WebSocket(serverUrl())
      } catch {
        setStatus('failed')
        return
      }
      ws.current = socket
      // Treat a connection that never opens as unreachable.
      openTimer = window.setTimeout(() => socket.readyState === WebSocket.CONNECTING && socket.close(), 4500)

      socket.onopen = () => {
        clearTimeout(openTimer)
        attempt = 0
        everOpened.current = true
        setWaking(false)
        setStatus('open')
        const s = session.current
        const msg: ClientMsg = s
          ? { t: 'resume', code: s.code, token: s.token }
          : intent.kind === 'create'
            ? { t: 'create', name: intent.name, mode: intent.mode, difficulty: intent.difficulty, display: intent.display, seen: loadSeen() }
            : intent.kind === 'join'
              ? { t: 'join', code: intent.code, name: intent.name, display: intent.display, seen: loadSeen() }
              : { t: 'resume', code: intent.code, token: intent.token }
        socket.send(JSON.stringify(msg))
      }

      socket.onmessage = (ev) => {
        let msg: ServerMsg
        try {
          msg = JSON.parse(String(ev.data)) as ServerMsg
        } catch {
          return
        }
        if (msg.t === 'room') {
          offset.current = msg.view.serverNow - Date.now()
          session.current = { code: msg.view.code, token: msg.view.you.token, mode: msg.view.mode, display: msg.view.you.display }
          saveSession(session.current)
          setError(null)
          setView(msg.view)
        } else if (msg.t === 'error') {
          setError({ message: msg.message, fatal: !!msg.fatal })
          if (msg.fatal) {
            stopped.current = true
            saveSession(null)
            setStatus('closed')
            socket.close()
          }
        }
      }

      socket.onclose = () => {
        clearTimeout(openTimer)
        if (stopped.current) return
        attempt += 1
        if (!everOpened.current) {
          const giveUp = patient ? Date.now() - startedAt > PATIENCE_MS : attempt >= 2
          if (giveUp) {
            setStatus('failed')
            return
          }
          if (attempt >= 2) {
            setWaking(true)
            if (attempt === 2) wakeServer()
          }
        }
        if (attempt > 8) {
          setStatus('failed')
          return
        }
        setStatus(everOpened.current ? 'reconnecting' : 'connecting')
        retry = window.setTimeout(connect, Math.min(4000, 400 * 2 ** attempt))
      }
    }

    connect()

    // Phones suspend sockets in the background: reconnect as soon as we're visible again.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && ws.current && ws.current.readyState > WebSocket.OPEN && !stopped.current) {
        clearTimeout(retry)
        connect()
      }
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      stopped.current = true
      clearTimeout(retry)
      clearTimeout(openTimer)
      document.removeEventListener('visibilitychange', onVisible)
      ws.current?.close()
    }
    // The intent is fixed for the lifetime of this hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = useCallback((msg: ClientMsg) => {
    const s = ws.current
    if (s && s.readyState === WebSocket.OPEN) s.send(JSON.stringify(msg))
  }, [])

  const leave = useCallback(() => {
    send({ t: 'leave' })
    stopped.current = true
    saveSession(null)
    ws.current?.close()
  }, [send])

  /** Current time on the server's clock. */
  const now = useCallback(() => Date.now() + offset.current, [])

  return { view, status, error, waking, send, leave, now }
}

/** Re-render on an interval while `active`, for countdowns. */
export function useTicker(active: boolean, ms = 200) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setTick((t) => t + 1), ms)
    return () => clearInterval(id)
  }, [active, ms])
}
