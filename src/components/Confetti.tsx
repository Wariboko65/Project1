import { useEffect, useRef } from 'react'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  vr: number
  size: number
  color: string
  life: number
  maxLife: number
}

const DEFAULT_COLORS = ['#C6FF3D', '#FF3DFF', '#38BDF8', '#ffffff']

interface Props {
  /** Fires a new burst each time this number changes to a new non-zero value. */
  fire: number
  colors?: string[]
  /** Burst origin as a fraction of the viewport. */
  origin?: { x: number; y: number }
  count?: number
}

/**
 * A short, soft burst that fans out from one point and fades away.
 * Only `fire` restarts it, so parent re-renders (timers etc.) never interrupt it.
 */
export function Confetti({ fire, colors = DEFAULT_COLORS, origin = { x: 0.5, y: 0.32 }, count = 46 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const opts = useRef({ colors, origin, count })
  opts.current = { colors, origin, count }

  useEffect(() => {
    if (!fire) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { colors: palette, origin: o, count: n } = opts.current
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const W = window.innerWidth
    const H = window.innerHeight
    canvas.width = W * dpr
    canvas.height = H * dpr

    const ox = W * o.x
    const oy = H * o.y
    const parts: Particle[] = Array.from({ length: n }, (_, i) => {
      // Fan upward in a ~200 degree arc so it reads as a pop, not a cannon.
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15
      const speed = 3.2 + Math.random() * 4.2
      return {
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.25,
        size: 4 + Math.random() * 4,
        color: palette[i % palette.length],
        life: 0,
        maxLife: 55 + Math.random() * 35,
      }
    })

    let raf = 0
    const step = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      let alive = 0
      for (const p of parts) {
        if (p.life >= p.maxLife) continue
        alive++
        p.life++
        p.vy += 0.14
        p.vx *= 0.97
        p.vy *= 0.97
        p.x += p.vx
        p.y += p.vy
        p.r += p.vr
        const t = p.life / p.maxLife
        ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.scale(1, Math.cos(p.life * 0.18))
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7)
        ctx.restore()
      }
      ctx.globalAlpha = 1
      if (alive > 0) raf = requestAnimationFrame(step)
      else ctx.clearRect(0, 0, W, H)
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [fire])

  return <canvas ref={ref} className="confetti" aria-hidden />
}
