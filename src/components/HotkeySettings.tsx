import { useState } from 'react'
import { Keyboard, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { getDefaultHotkeys } from '@electron/shared/constants'
import { pasteHotkeyIssue } from '@electron/shared/paste-hotkey'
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

const HOTKEY_KEYS = ['pttKey', 'pasteLastKey', 'toggleSettings', 'translateKey'] as const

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
    if (key === 'pasteLastKey' && !nextValue) {
      setErrors({})
      onChange({ ...config, pasteLastKey: '' })
      return
    }
    const validation = validateHotkey(nextValue, { allowModifierOnly: key === 'pttKey' })
    if (!validation.valid) {
      const message = getValidationMessage(validation.messageKey)
      setErrors((prev) => ({ ...prev, [key]: message }))
      return
    }

    if (HOTKEY_KEYS.some((other) => other !== key && nextValue === config[other])) {
      const message = t('hotkey.toast.duplicateDesc')
      setErrors((prev) => ({ ...prev, [key]: message }))
      return
    }

    const issue = pasteHotkeyIssue({ ...config, [key]: nextValue })
    if (issue) {
      setErrors((prev) => ({ ...prev, [key]: t(`hotkey.validation.${issue}`) }))
      return
    }
    setErrors({})
    onChange({ ...config, [key]: nextValue })
  }

  const handleReset = () => {
    const defaults = getDefaultHotkeys(window.electronAPI?.platform)
    onChange({
      pttKey: defaults.PTT,
      pasteLastKey: defaults.PASTE_LAST,
      toggleSettings: defaults.SETTINGS,
      translateKey: defaults.TRANSLATE,
    })
    setErrors({})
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
      className="py-0"
    >
      <div className="divide-y">
        <HotkeyRecorder
          label={t('hotkey.pttLabel')}
          value={config.pttKey}
          onChange={(value) => handleHotkeyChange('pttKey', value)}
          hasError={Boolean(errors.pttKey)}
          errorMessage={errors.pttKey}
          allowModifierOnly
        />
        <HotkeyRecorder
          label={t('hotkey.pasteLastLabel')}
          description={t('hotkey.pasteLastDescription')}
          value={config.pasteLastKey}
          onChange={(value) => handleHotkeyChange('pasteLastKey', value)}
          hasError={Boolean(errors.pasteLastKey)}
          errorMessage={errors.pasteLastKey}
          clearable
        />
        <HotkeyRecorder
          label={t('hotkey.settingsLabel')}
          value={config.toggleSettings}
          onChange={(value) => handleHotkeyChange('toggleSettings', value)}
          hasError={Boolean(errors.toggleSettings)}
          errorMessage={errors.toggleSettings}
        />
        <HotkeyRecorder
          label={t('hotkey.translateLabel')}
          value={config.translateKey}
          onChange={(value) => handleHotkeyChange('translateKey', value)}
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
