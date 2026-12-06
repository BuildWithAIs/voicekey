import { useTranslation } from 'react-i18next'
import { getHotkeyKeyLabel } from '@/lib/hotkey-utils'
import { cn } from '@/lib/utils'

interface HotkeyKeysProps {
  value: string
  className?: string
}

/** Renders an Electron Accelerator string as physical keycaps. */
export function HotkeyKeys({ value, className }: HotkeyKeysProps) {
  const { t } = useTranslation()
  const isMac = window.electronAPI?.platform === 'darwin'
  const parts = (value || '').split('+').filter(Boolean)

  if (parts.length === 0) {
    return <span className="text-muted-foreground text-xs">{t('hotkey.notSet')}</span>
  }

  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      {parts.map((part, index) => (
        <kbd key={index} className={cn('vk-keycap', part === 'Space' && 'is-wide')}>
          {getHotkeyKeyLabel(part, isMac)}
        </kbd>
      ))}
    </span>
  )
}
