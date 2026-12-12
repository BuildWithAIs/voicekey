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
import { Pencil } from 'lucide-react'
import { HotkeyKeys } from './HotkeyKeys'
import { Button } from './ui/button'
import { cn } from '@/lib/utils'

interface HotkeyRecorderProps {
  value: string
  onChange: (value: string) => void
  label: string
  description?: string
  clearable?: boolean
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
  clearable = false,
  disabled = false,
  hasError = false,
  errorMessage,
  allowModifierOnly = false,
}: HotkeyRecorderProps) {
  const { t } = useTranslation()
  const [isRecording, setIsRecording] = useState(false)
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(() => new Set())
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
    <div ref={recorderRef} className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 flex-[1_1_230px]">
        <div className="text-sm font-medium">{label}</div>
        {description && !hasError && (
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
        )}
        {hasError && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {errorMessage}
          </p>
        )}
      </div>
      <div className="ml-auto flex max-w-full items-center gap-3">
        {isRecording && clearable && value && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              resetRecording()
              onChange('')
            }}
          >
            {t('hotkey.clear')}
          </Button>
        )}
        <button
          type="button"
          onClick={startRecording}
          disabled={disabled || isRecording}
          aria-label={`${label} ${displayValue}`}
          className={cn(
            'min-w-0 cursor-pointer rounded-md text-[13px] focus-visible:ring-2 focus-visible:ring-ring',
            isRecording
              ? 'cursor-default bg-accent px-3 py-1.5 text-accent-foreground'
              : 'hover:text-accent-foreground',
          )}
        >
          {isRecording ? (
            displayValue
          ) : (
            <HotkeyKeys value={value} className="flex-wrap justify-end [&_kbd]:shadow-none" />
          )}
        </button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={isRecording ? resetRecording : startRecording}
          disabled={disabled}
          aria-label={`${t(isRecording ? 'hotkey.cancel' : 'hotkey.record')} ${label}`}
        >
          {!isRecording && <Pencil className="size-3.5" />}
          {t(isRecording ? 'hotkey.cancel' : 'hotkey.record')}
        </Button>
      </div>
    </div>
  )
}
