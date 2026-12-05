import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.section
      className={`screen ${className}`}
      initial={{ opacity: 0, y: 24, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -16, filter: 'blur(6px)' }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.section>
  )
}
