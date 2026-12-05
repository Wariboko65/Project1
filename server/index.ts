import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomInt } from 'node:crypto'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientMsg, Difficulty } from '../src/shared/protocol.ts'
import { LIVE } from './ai.ts'
import { Room, cleanText, send } from './room.ts'

const PORT = Number(process.env.PORT ?? 8787)
const here = fileURLToPath(new URL('.', import.meta.url))
const DIST = resolve(here, '..', 'dist')

// ---------- static files (the built game) ----------

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, live: LIVE }))
    return
  }
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  let file = join(DIST, path)
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end()
    return
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    path = '/index.html'
    file = join(DIST, 'index.html')
  }
  if (!existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('Build the client first: npm run build')
    return
  }
  const ext = extname(file)
  res.writeHead(200, {
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  createReadStream(file).pipe(res)
})

// ---------- rooms ----------

const rooms = new Map<string, Room>()
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

function newCode(): string {
  for (;;) {
    const code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
    if (!rooms.has(code)) return code
  }
}

const sessions = new WeakMap<WebSocket, { room: Room; playerId: string }>()

function parse(raw: unknown): ClientMsg | null {
  try {
    const msg = JSON.parse(String(raw)) as ClientMsg
    return msg && typeof msg === 'object' && typeof msg.t === 'string' ? msg : null
  } catch {
    return null
  }
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 })

wss.on('connection', (ws) => {
  let alive = true
  ws.on('pong', () => (alive = true))
  const ping = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, 25_000)

  ws.on('message', (raw) => {
    const msg = parse(raw)
    if (!msg) return
    const session = sessions.get(ws)

    if (msg.t === 'create') {
      if (session) return
      const mode = msg.mode === 'solo' ? 'solo' : 'party'
      const difficulty: Difficulty = msg.difficulty === 'hard' ? 'hard' : 'normal'
      const display = msg.display === true && mode === 'party'
      const room = new Room(newCode(), mode, difficulty)
      rooms.set(room.code, room)
      const p = room.addPlayer(msg.name, ws, display, msg.seen)
      if (typeof p === 'string') return send(ws, { t: 'error', message: p, fatal: true })
      sessions.set(ws, { room, playerId: p.id })
      if (mode === 'solo') room.handle(p, { t: 'start' })
      else room.broadcast()
      return
    }

    if (msg.t === 'join') {
      if (session) return
      const room = rooms.get(cleanText(msg.code, 8).toUpperCase())
      if (!room || room.mode !== 'party') return send(ws, { t: 'error', message: 'No room with that code. Check it and try again.', fatal: true })
      const p = room.addPlayer(msg.name, ws, msg.display === true, msg.seen)
      if (typeof p === 'string') return send(ws, { t: 'error', message: p, fatal: true })
      sessions.set(ws, { room, playerId: p.id })
      room.broadcast()
      return
    }

    if (msg.t === 'resume') {
      const room = rooms.get(cleanText(msg.code, 8).toUpperCase())
      const p = room && typeof msg.token === 'string' ? room.resume(msg.token, ws) : null
      if (!room || !p) return send(ws, { t: 'error', message: 'That game has ended.', fatal: true })
      sessions.set(ws, { room, playerId: p.id })
      room.broadcast()
      return
    }

    if (!session) return
    const p = session.room.players.get(session.playerId)
    if (!p) return
    session.room.handle(p, msg)
    if (msg.t === 'leave') sessions.delete(ws)
  })

  ws.on('close', () => {
    clearInterval(ping)
    const session = sessions.get(ws)
    if (session) session.room.detach(ws)
  })
})

// Clean up rooms nobody has touched for a while.
setInterval(() => {
  const now = Date.now()
  for (const [code, room] of rooms) {
    const idle = now - room.lastActive
    if ((room.connectedCount() === 0 && idle > 5 * 60_000) || idle > 2 * 60 * 60_000) {
      room.dispose()
      rooms.delete(code)
    }
  }
}, 60_000).unref()

server.listen(PORT, () => {
  console.log(`Who's the AI? server on http://localhost:${PORT}  (AI answers: ${LIVE ? 'live' : 'scripted, no API key set'})`)
})
