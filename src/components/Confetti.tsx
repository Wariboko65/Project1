import { useEffect, useRef } from 'react'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  vr: number
  w: number
  h: number
  color: string
  life: number
}

const COLORS = ['#C6FF3D', '#FF3DFF', '#38BDF8', '#FFB547', '#ffffff']

/** Full-screen canvas confetti burst. Re-fires whenever `fire` changes to a new truthy value. */
export function Confetti({ fire, colors = COLORS }: { fire: number; colors?: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!fire) return
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      canvas.width = window.innerWidth * dpr
      canvas.height = window.innerHeight * dpr
    }
    resize()
    const W = window.innerWidth
    const H = window.innerHeight
    const parts: Particle[] = []
    for (let i = 0; i < 160; i++) {
      const fromLeft = i % 2 === 0
      parts.push({
        x: fromLeft ? -10 : W + 10,
        y: H * 0.7,
        vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 9),
        vy: -(9 + Math.random() * 12),
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.4,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 10,
        color: colors[i % colors.length],
        life: 0,
      })
    }
    let raf = 0
    const step = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      let alive = 0
      for (const p of parts) {
        p.life++
        p.vy += 0.32
        p.vx *= 0.985
        p.vy *= 0.985
        p.x += p.vx
        p.y += p.vy
        p.r += p.vr
        if (p.y < H + 40) alive++
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.scale(1, Math.cos(p.life * 0.15))
        ctx.fillStyle = p.color
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        ctx.restore()
      }
      if (alive > 0) raf = requestAnimationFrame(step)
      else ctx.clearRect(0, 0, W, H)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [fire, colors])

  return <canvas ref={ref} className="confetti" aria-hidden />
}
