import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  buildAccelerator,
  formatHotkey,
  hasNonModifierKey,
  isAcceleratorModifier,
  isModifierOnly,
  normalizeKey,
} from '@/lib/hotkey-utils'
import { cn } from '@/lib/utils'

interface HotkeyRecorderProps {
  value: string
  onChange: (value: string) => void
  label: string
  description?: string
  disabled?: boolean
  hasError?: boolean
  errorMessage?: string
  allowModifierOnly?: boolean
}

export function HotkeyRecorder({
  value,
  onChange,
  label,
  description,
  disabled = false,
  hasError = false,
  errorMessage,
  allowModifierOnly = false,
}: HotkeyRecorderProps) {
  const { t } = useTranslation()
  const [isRecording, setIsRecording] = useState(false)
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(new Set())
  const pressedKeysRef = useRef<Set<string>>(new Set())
  const recorderRef = useRef<HTMLDivElement>(null)

  const resetRecording = useCallback(() => {
    setIsRecording(false)
    pressedKeysRef.current.clear()
    setPressedKeys(new Set())
  }, [])

  useEffect(() => {
    if (!isRecording || disabled) return

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        resetRecording()
        return
      }
      const key = normalizeKey(e)
      if (key) {
        pressedKeysRef.current.add(key)
        setPressedKeys(new Set(pressedKeysRef.current))
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()

      if (
        isModifierOnly(e.key) &&
        pressedKeysRef.current.size === 1 &&
        !hasNonModifierKey(pressedKeysRef.current)
      ) {
        if (!allowModifierOnly) {
          toast.error(t('hotkey.toast.invalid'), {
            description: t('hotkey.validation.modifierOnly'),
          })
        } else {
          const accelerator = normalizeKey(e)
          if (accelerator) onChange(accelerator)
        }
        resetRecording()
        return
      }

      if (pressedKeysRef.current.size > 0) {
        const mainKeyCount = [...pressedKeysRef.current].filter(
          (k) => !isAcceleratorModifier(k),
        ).length
        if (mainKeyCount > 1) {
          toast.error(t('hotkey.toast.invalid'), {
            description: t('hotkey.validation.multiple'),
          })
        } else {
          const accelerator = buildAccelerator(pressedKeysRef.current)
          if (accelerator) onChange(accelerator)
        }
        resetRecording()
      }
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (recorderRef.current && !recorderRef.current.contains(e.target as Node)) {
        resetRecording()
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('keyup', handleKeyUp, true)
    window.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('blur', resetRecording)

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('keyup', handleKeyUp, true)
      window.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('blur', resetRecording)
    }
  }, [allowModifierOnly, disabled, isRecording, onChange, resetRecording, t])

  const startRecording = useCallback(() => {
    if (disabled) return
    setIsRecording(true)
    pressedKeysRef.current.clear()
    setPressedKeys(new Set())
  }, [disabled])

  const displayValue = isRecording
    ? pressedKeys.size > 0
      ? formatHotkey(buildAccelerator(pressedKeys), t('hotkey.notSet'))
      : t('hotkey.recordingHint')
    : formatHotkey(value, t('hotkey.notSet'))

  return (
    <div ref={recorderRef} className="hotkey-recorder space-y-2">
      {label && <label className="text-sm font-medium text-foreground">{label}</label>}

      <div className="flex items-center gap-2">
        <div
          onClick={startRecording}
          className={cn(
            'flex-1 px-4 py-2.5 rounded-lg border cursor-pointer transition-[background-color,border-color,box-shadow,color]',
            'bg-background text-foreground font-mono text-sm select-none',
            isRecording
              ? 'border-primary ring-2 ring-primary/30 animate-pulse'
              : 'border-border hover:border-primary/50',
            hasError && 'border-destructive',
            disabled && 'opacity-50 cursor-not-allowed hover:border-border',
          )}
        >
          <span className={isRecording && pressedKeys.size === 0 ? 'text-muted-foreground' : ''}>
            {displayValue}
          </span>
        </div>

        <button
          type="button"
          onClick={startRecording}
          disabled={disabled || isRecording}
          className={cn(
            'px-4 py-2.5 rounded-lg text-sm font-medium transition-colors',
            'bg-secondary text-secondary-foreground hover:bg-secondary/80',
            'focus:outline-none focus:ring-2 focus:ring-primary/50',
            (disabled || isRecording) && 'opacity-50 cursor-not-allowed',
          )}
        >
          {isRecording ? t('hotkey.recording') : t('hotkey.record')}
        </button>
      </div>

      {description && !hasError && <p className="text-xs text-muted-foreground">{description}</p>}
      {hasError && errorMessage && <p className="text-xs text-destructive">{errorMessage}</p>}
    </div>
  )
}
