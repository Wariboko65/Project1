// Shareable result card: a portrait image (good for stories and group chats)
// plus the emoji text, with a clipboard fallback.

export interface CardData {
  kicker: string
  title: string
  won: boolean
  /** One entry per elimination: true = AI caught, false = human voted out. */
  trail: boolean[]
  lines: string[]
}

const W = 1080
const H = 1350
const DISPLAY = "'Bricolage Grotesque Variable', 'Inter Variable', system-ui, sans-serif"
const BODY = "'Inter Variable', system-ui, sans-serif"

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export async function renderCard(c: CardData): Promise<Blob | null> {
  try {
    await Promise.all([document.fonts.load(`800 120px ${DISPLAY}`), document.fonts.load(`500 40px ${BODY}`)])
  } catch {
    /* fonts are optional */
  }
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Background with a soft glow in the outcome's colour.
  ctx.fillStyle = '#07070f'
  ctx.fillRect(0, 0, W, H)
  const accent = c.won ? '#c6ff3d' : '#ff5a5f'
  const glow = ctx.createRadialGradient(W / 2, 380, 40, W / 2, 380, 760)
  glow.addColorStop(0, c.won ? 'rgba(198,255,61,0.22)' : 'rgba(255,90,95,0.22)')
  glow.addColorStop(1, 'rgba(7,7,15,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  const glow2 = ctx.createRadialGradient(W, H, 40, W, H, 700)
  glow2.addColorStop(0, 'rgba(255,61,255,0.16)')
  glow2.addColorStop(1, 'rgba(7,7,15,0)')
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, W, H)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = '#f4f3ff'
  ctx.font = `800 64px ${DISPLAY}`
  ctx.fillText("Who's the AI?", W / 2, 150)

  ctx.fillStyle = '#9a98b5'
  ctx.font = `600 36px ${BODY}`
  ctx.fillText(c.kicker.toUpperCase(), W / 2, 215)

  ctx.fillStyle = accent
  ctx.font = `800 128px ${DISPLAY}`
  ctx.fillText(c.title, W / 2, 420, W - 120)

  // Trail of votes as chips.
  const n = Math.max(1, c.trail.length)
  const size = Math.min(130, Math.floor((W - 160) / n) - 20)
  const gap = 20
  const total = n * size + (n - 1) * gap
  let x = (W - total) / 2
  const y = 520
  ctx.font = `${Math.floor(size * 0.55)}px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`
  ctx.textBaseline = 'middle'
  for (const caught of c.trail) {
    roundRect(ctx, x, y, size, size, size * 0.28)
    ctx.fillStyle = caught ? 'rgba(198,255,61,0.16)' : 'rgba(255,90,95,0.16)'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = caught ? 'rgba(198,255,61,0.7)' : 'rgba(255,90,95,0.7)'
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.fillText(caught ? '🤖' : '🙋', x + size / 2, y + size / 2 + 4)
    x += size + gap
  }
  ctx.textBaseline = 'alphabetic'

  // Detail lines.
  let ly = y + size + 130
  c.lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? '#f4f3ff' : '#9a98b5'
    ctx.font = i === 0 ? `700 56px ${DISPLAY}` : `500 40px ${BODY}`
    ctx.fillText(line, W / 2, ly, W - 140)
    ly += i === 0 ? 80 : 60
  })

  // Footer call to action.
  roundRect(ctx, 140, H - 230, W - 280, 120, 60)
  ctx.fillStyle = accent
  ctx.fill()
  ctx.fillStyle = '#07070f'
  ctx.font = `800 44px ${DISPLAY}`
  ctx.textBaseline = 'middle'
  ctx.fillText('Can you spot the AI?', W / 2, H - 170)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#9a98b5'
  ctx.font = `500 32px ${BODY}`
  ctx.fillText(location.host, W / 2, H - 50)

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
}

/**
 * Shares the image card with the text where the device supports it,
 * otherwise the text, otherwise copies the text. Returns what happened.
 */
export async function shareResult(text: string, card: CardData): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const url = `${location.origin}${location.pathname}`
  const full = `${text}\n${url}`
  try {
    if (navigator.share) {
      const blob = await renderCard(card)
      const file = blob ? new File([blob], 'whos-the-ai.png', { type: 'image/png' }) : null
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: full })
      } else {
        await navigator.share({ text: full })
      }
      return 'shared'
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') return 'cancelled'
  }
  try {
    await navigator.clipboard.writeText(full)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/** Saves the card as a PNG (for desktops without a share sheet). */
export async function downloadCard(card: CardData) {
  const blob = await renderCard(card)
  if (!blob) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'whos-the-ai.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
