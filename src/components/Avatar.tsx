import { motion } from 'framer-motion'
import { useMemo } from 'react'
import type { Suspect } from '../game/engine'

type AvatarState = 'idle' | 'typing' | 'robot' | 'human-out'

interface Props {
  suspect: Pick<Suspect, 'id' | 'color' | 'face'>
  size?: number
  state?: AvatarState
}

const SHAPES = [
  // circle
  'M50 6a44 44 0 1 1 0 88a44 44 0 1 1 0-88z',
  // squircle
  'M50 6c30 0 44 14 44 44s-14 44-44 44S6 80 6 50 20 6 50 6z',
  // soft blob
  'M52 6c24 2 42 18 42 44 0 28-20 44-44 44C24 94 6 76 6 50 6 24 26 4 52 6z',
]

function Eyes({ variant, robot }: { variant: number; robot: boolean }) {
  if (robot) {
    return (
      <g>
        <rect x="27" y="38" width="16" height="10" rx="2" fill="#0B0B12" />
        <rect x="57" y="38" width="16" height="10" rx="2" fill="#0B0B12" />
        <motion.rect
          x="29" y="40" width="12" height="6" rx="1" fill="#FF3DFF"
          animate={{ opacity: [1, 0.35, 1] }}
          transition={{ duration: 0.6, repeat: Infinity }}
        />
        <motion.rect
          x="59" y="40" width="12" height="6" rx="1" fill="#FF3DFF"
          animate={{ opacity: [1, 0.35, 1] }}
          transition={{ duration: 0.6, repeat: Infinity, delay: 0.15 }}
        />
      </g>
    )
  }
  switch (variant) {
    case 0:
      return (
        <g fill="#0B0B12">
          <circle cx="36" cy="43" r="5" />
          <circle cx="64" cy="43" r="5" />
        </g>
      )
    case 1:
      return (
        <g fill="#0B0B12">
          <ellipse cx="36" cy="43" rx="4" ry="6.5" />
          <ellipse cx="64" cy="43" rx="4" ry="6.5" />
          <circle cx="37.5" cy="40.5" r="1.6" fill="#fff" />
          <circle cx="65.5" cy="40.5" r="1.6" fill="#fff" />
        </g>
      )
    case 2:
      return (
        <g stroke="#0B0B12" strokeWidth="4" strokeLinecap="round" fill="none">
          <path d="M29 44q7-7 14 0" />
          <path d="M57 44q7-7 14 0" />
        </g>
      )
    default:
      return (
        <g>
          <circle cx="36" cy="43" r="8" fill="#fff" />
          <circle cx="64" cy="43" r="8" fill="#fff" />
          <circle cx="38" cy="44" r="4" fill="#0B0B12" />
          <circle cx="66" cy="44" r="4" fill="#0B0B12" />
        </g>
      )
  }
}

function Mouth({ variant, state }: { variant: number; state: AvatarState }) {
  if (state === 'robot') {
    return (
      <g fill="#0B0B12">
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={34 + i * 7} y="62" width="4" height="6" rx="1" />
        ))}
      </g>
    )
  }
  if (state === 'typing') {
    return (
      <motion.ellipse
        cx="50" cy="65" rx="7" fill="#0B0B12"
        animate={{ ry: [2, 5, 2] }}
        transition={{ duration: 0.35, repeat: Infinity }}
      />
    )
  }
  switch (variant) {
    case 0:
      return <path d="M38 62q12 12 24 0" stroke="#0B0B12" strokeWidth="4" strokeLinecap="round" fill="none" />
    case 1:
      return <path d="M40 64h20" stroke="#0B0B12" strokeWidth="4" strokeLinecap="round" />
    case 2:
      return <path d="M38 60q12 14 24 0z" fill="#0B0B12" />
    default:
      return <path d="M40 66q5-6 10 0t10 0" stroke="#0B0B12" strokeWidth="3.5" strokeLinecap="round" fill="none" />
  }
}

export function Avatar({ suspect, size = 56, state = 'idle' }: Props) {
  const blinkDelay = useMemo(() => 1.5 + Math.random() * 3, [])
  const robot = state === 'robot'
  const out = state === 'human-out'
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      style={{ display: 'block', overflow: 'visible', filter: out ? 'grayscale(1) brightness(0.7)' : undefined }}
      animate={robot ? { x: [0, -2, 2, -1, 0] } : { x: 0 }}
      transition={robot ? { duration: 0.25, repeat: Infinity, repeatDelay: 1.6 } : undefined}
    >
      <path d={SHAPES[suspect.face.shape]} fill={robot ? '#C7C9D9' : suspect.color} />
      {robot && (
        <g stroke="#0B0B12" strokeWidth="3" strokeLinecap="round">
          <path d="M50 6V-4" />
          <circle cx="50" cy="-6" r="4" fill="#FF3DFF" stroke="none" />
        </g>
      )}
      {/* cheeks */}
      {!robot && (
        <g fill="#fff" opacity="0.22">
          <ellipse cx="24" cy="58" rx="7" ry="4" />
          <ellipse cx="76" cy="58" rx="7" ry="4" />
        </g>
      )}
      <motion.g
        style={{ originY: '43px', transformBox: 'view-box' }}
        animate={robot || out ? undefined : { scaleY: [1, 1, 0.1, 1] }}
        transition={{ duration: 0.22, times: [0, 0.4, 0.6, 1], repeat: Infinity, repeatDelay: blinkDelay }}
      >
        {!out && <Eyes variant={suspect.face.eyes} robot={robot} />}
      </motion.g>
      <Mouth variant={suspect.face.mouth} state={state} />
      {out && (
        <g stroke="#0B0B12" strokeWidth="5" strokeLinecap="round" opacity="0.85">
          <path d="M30 36l12 12M42 36l-12 12" />
          <path d="M58 36l12 12M70 36l-12 12" />
        </g>
      )}
    </motion.svg>
  )
}
