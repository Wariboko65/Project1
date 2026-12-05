// Tiny synthesized sound kit (no audio files) + haptics.

let ctx: AudioContext | null = null
let muted = (() => {
  try {
    return localStorage.getItem('wta.muted') === '1'
  } catch {
    return false
  }
})()

export function isMuted() {
  return muted
}

export function setMuted(m: boolean) {
  muted = m
  try {
    localStorage.setItem('wta.muted', m ? '1' : '0')
  } catch {
    /* ignore */
  }
}

function ac(): AudioContext | null {
  if (muted) return null
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!C) return null
    ctx = new C()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; delay?: number; slideTo?: number } = {}) {
  const c = ac()
  if (!c) return
  const t0 = c.currentTime + (opts.delay ?? 0)
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = opts.type ?? 'sine'
  o.frequency.setValueAtTime(freq, t0)
  if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur)
  const peak = opts.gain ?? 0.08
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g).connect(c.destination)
  o.start(t0)
  o.stop(t0 + dur + 0.02)
}

export function buzz(pattern: number | number[]) {
  if (muted) return
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* ignore */
  }
}

export const sfx = {
  tap() {
    tone(660, 0.06, { type: 'triangle', gain: 0.05 })
    buzz(8)
  },
  pop() {
    tone(420, 0.12, { type: 'sine', gain: 0.07, slideTo: 880 })
  },
  key() {
    tone(1800 + Math.random() * 400, 0.025, { type: 'square', gain: 0.012 })
  },
  message() {
    tone(880, 0.07, { type: 'sine', gain: 0.05 })
    tone(1320, 0.09, { type: 'sine', gain: 0.04, delay: 0.06 })
  },
  select() {
    tone(520, 0.08, { type: 'triangle', gain: 0.06 })
    buzz(12)
  },
  tick() {
    tone(1200, 0.03, { type: 'square', gain: 0.02 })
  },
  drumroll() {
    for (let i = 0; i < 14; i++) tone(140 + i * 6, 0.05, { type: 'triangle', gain: 0.05, delay: i * 0.075 })
  },
  caught() {
    // glitchy robot arpeggio
    ;[392, 523, 659, 1046].forEach((f, i) => tone(f, 0.14, { type: 'square', gain: 0.04, delay: i * 0.07 }))
    tone(2093, 0.25, { type: 'sine', gain: 0.03, delay: 0.3 })
    buzz([20, 40, 20])
  },
  wrong() {
    tone(220, 0.35, { type: 'sawtooth', gain: 0.05, slideTo: 110 })
    tone(233, 0.35, { type: 'sawtooth', gain: 0.03, slideTo: 116 })
    buzz([60, 50, 120])
  },
  win() {
    ;[523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.22, { type: 'triangle', gain: 0.06, delay: i * 0.09 }))
  },
  lose() {
    ;[392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.06, delay: i * 0.14 }))
  },
}
