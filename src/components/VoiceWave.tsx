import { memo, useMemo, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'

interface VoiceWaveProps {
  bars?: number
  className?: string
}

/** Static decorative waveform bars inheriting currentColor. */
export const VoiceWave = memo(({ bars = 32, className }: VoiceWaveProps) => {
  const heights = useMemo(
    () =>
      Array.from({ length: bars }, (_, i) => {
        const v = Math.abs(Math.sin(i * 0.7) * 0.6 + Math.sin(i * 0.27 + 1) * 0.4)
        return Math.round((0.18 + v * 0.82) * 100)
      }),
    [bars],
  )

  return (
    <div className={cn('vk-wave', className)} aria-hidden="true">
      {heights.map((height, i) => (
        <span
          key={i}
          className="vk-wave-bar"
          style={{ ['--h' as string]: `${height}%` } as CSSProperties}
        />
      ))}
    </div>
  )
})

VoiceWave.displayName = 'VoiceWave'
