import { useState } from 'react'
import { Keyboard, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { getDefaultHotkeys } from '@electron/shared/constants'
import type { HotkeyConfig } from '@electron/shared/types'
import { Button } from '@/components/ui/button'
import { type HotkeyValidationMessage, validateHotkey } from '@/lib/hotkey-utils'
import { SectionCard } from '@/pages/settings/primitives'
import { HotkeyRecorder } from './HotkeyRecorder'

interface HotkeySettingsProps {
  value: HotkeyConfig
  originalValue: HotkeyConfig | null
  isLoading?: boolean
  onChange: (value: HotkeyConfig) => void
}

const HOTKEY_KEYS = ['pttKey', 'toggleSettings', 'translateKey'] as const

export function HotkeySettings({
  value: config,
  originalValue,
  isLoading = false,
  onChange,
}: HotkeySettingsProps) {
  const { t } = useTranslation()
  const [errors, setErrors] = useState<Record<string, string>>({})

  const isDirty =
    Boolean(originalValue) && HOTKEY_KEYS.some((key) => config[key] !== originalValue?.[key])

  const getValidationMessage = (messageKey?: HotkeyValidationMessage) =>
    messageKey ? t(`hotkey.validation.${messageKey}`) : t('hotkey.validation.missing')

  const handleHotkeyChange = (key: (typeof HOTKEY_KEYS)[number], nextValue: string) => {
    const validation = validateHotkey(nextValue, { allowModifierOnly: key === 'pttKey' })
    if (!validation.valid) {
      const message = getValidationMessage(validation.messageKey)
      setErrors((prev) => ({ ...prev, [key]: message }))
      toast.error(
        validation.messageKey === 'conflict'
          ? t('hotkey.toast.conflict')
          : t('hotkey.toast.invalid'),
        { description: message },
      )
      return
    }

    if (HOTKEY_KEYS.some((other) => other !== key && nextValue === config[other])) {
      const message = t('hotkey.toast.duplicateDesc')
      setErrors((prev) => ({ ...prev, [key]: message }))
      toast.error(t('hotkey.toast.duplicate'), { description: message })
      return
    }

    setErrors((prev) => ({ ...prev, [key]: '' }))
    onChange({ ...config, [key]: nextValue })
  }

  const handleReset = () => {
    const defaults = getDefaultHotkeys(window.electronAPI?.platform)
    onChange({
      pttKey: defaults.PTT,
      toggleSettings: defaults.SETTINGS,
      translateKey: defaults.TRANSLATE,
    })
    setErrors({})
    toast.info(t('hotkey.toast.reset'), { duration: 1500 })
  }

  if (isLoading) {
    return (
      <section className="rounded-2xl border bg-card p-5 py-8 shadow-sm">
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-primary" />
          <span>{t('hotkey.loading')}</span>
        </div>
      </section>
    )
  }

  return (
    <SectionCard
      icon={<Keyboard className="h-[18px] w-[18px]" />}
      title={t('hotkey.title')}
      aside={<span className="text-xs text-muted-foreground">{t('hotkey.description')}</span>}
      className="py-0"
    >
      <div className="divide-y">
        <HotkeyRecorder
          label={t('hotkey.pttLabel')}
          value={config.pttKey}
          onChange={(value) => handleHotkeyChange('pttKey', value)}
          description={t('hotkey.pttHint')}
          hasError={Boolean(errors.pttKey)}
          errorMessage={errors.pttKey}
          allowModifierOnly
        />
        <HotkeyRecorder
          label={t('hotkey.settingsLabel')}
          value={config.toggleSettings}
          onChange={(value) => handleHotkeyChange('toggleSettings', value)}
          description={t('hotkey.settingsHint')}
          hasError={Boolean(errors.toggleSettings)}
          errorMessage={errors.toggleSettings}
        />
        <HotkeyRecorder
          label={t('hotkey.translateLabel')}
          value={config.translateKey}
          onChange={(value) => handleHotkeyChange('translateKey', value)}
          description={t('hotkey.translateHint')}
          hasError={Boolean(errors.translateKey)}
          errorMessage={errors.translateKey}
        />

        <div className="flex flex-wrap items-center justify-between py-2.5">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 text-muted-foreground"
            onClick={handleReset}
          >
            <RotateCcw className="size-3.5" />
            {t('hotkey.reset')}
          </Button>
          {isDirty && originalValue && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(originalValue)
                setErrors({})
              }}
            >
              {t('hotkey.cancel')}
            </Button>
          )}
        </div>
      </div>
    </SectionCard>
  )
}
