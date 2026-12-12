import { useEffect, useState } from 'react'

const BAR_COUNT = 27
const bars = Array.from({ length: BAR_COUNT }, (_, position) => ({
  position,
  envelope: 0.45 + 0.55 * Math.sin((position * Math.PI) / (BAR_COUNT - 1)),
}))

/** One bar per microphone sample. Silence stays flat and doesn't run a render loop. */
export function Waveform() {
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0))

  useEffect(() => {
    return window.electronAPI.onAudioLevel((level) => {
      const amplitude = Math.sqrt(Math.max(0, level - 0.012))
      setLevels((previous) => {
        if (!amplitude && !previous.some(Boolean)) return previous
        return [...previous.slice(1), amplitude]
      })
    })
  }, [])

  return (
    <span className="hud-wave" aria-hidden="true">
      {bars.map(({ position, envelope }) => {
        const value = levels[position] * envelope
        return (
          <i
            key={position}
            style={{ transform: `scaleY(${0.12 + value * 0.88})`, opacity: 0.48 + value * 0.52 }}
          />
        )
      })}
    </span>
  )
}
