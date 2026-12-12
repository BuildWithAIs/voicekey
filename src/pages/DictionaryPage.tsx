import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppConfig } from '@electron/shared/types'
import { normalizeUserDictionary } from '@electron/shared/user-dictionary'
import { UserDictionary } from '@/components/UserDictionary'
import { Button } from '@/components/ui/button'

export default function DictionaryPage() {
  const { t } = useTranslation()
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const pendingSaveRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    void window.electronAPI.getConfig().then(
      (value) => {
        if (!cancelled) setConfig(value)
      },
      () => {
        if (!cancelled) setLoadFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [reload])

  async function saveTerms(terms: string[]): Promise<boolean> {
    if (pendingSaveRef.current) return false
    pendingSaveRef.current = true
    setSaving(true)
    setSaveFailed(false)
    try {
      const userDictionary = normalizeUserDictionary(terms)
      // Persist each explicit action immediately, even if the user navigates away.
      await window.electronAPI.setConfig({ userDictionary })
      setConfig((current) => (current ? { ...current, userDictionary } : current))
      return true
    } catch {
      setSaveFailed(true)
      return false
    } finally {
      pendingSaveRef.current = false
      setSaving(false)
    }
  }

  if (loadFailed) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3">
        <p role="alert" className="text-muted-foreground">
          {t('dictionary.loadFailed')}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            setLoadFailed(false)
            setReload((value) => value + 1)
          }}
        >
          {t('dictionary.retry')}
        </Button>
      </div>
    )
  }

  if (!config) {
    return (
      <p className="p-8 text-muted-foreground" role="status">
        {t('common.loading')}
      </p>
    )
  }

  const localHotwords = config.asr.streamingEnabled || config.asr.classicModel === 'qwen3-asr'
  const cloudEditing = config.llmRefine.enabled || config.llmRefine.translateOutput

  return (
    <div className="mx-auto max-w-[1040px] space-y-6 px-6 py-7 sm:px-8">
      <header className="space-y-1.5">
        <h1 className="font-display text-[26px] font-bold tracking-tight">
          {t('dictionary.title')}
        </h1>
        <div
          id="dictionary-help"
          className="space-y-1 text-sm leading-relaxed text-secondary-foreground"
        >
          <p>
            {t(
              !localHotwords && cloudEditing
                ? 'dictionary.legacyDescription'
                : 'dictionary.description',
            )}
          </p>
          {!localHotwords && !cloudEditing && (
            <p className="[&_a]:font-medium [&_a]:text-accent-foreground [&_a:hover]:underline">
              {t('dictionary.inactive')}{' '}
              <span className="inline-block">
                <a href="#/settings">{t('dictionary.openVoiceSettings')}</a>{' '}
                {t('dictionary.alternative')}{' '}
                <a href="#/settings/text">{t('dictionary.openSettings')}</a>
              </span>
            </p>
          )}
        </div>
      </header>

      {saveFailed && (
        <p role="alert" className="text-sm text-destructive">
          {t('dictionary.saveFailed')}
        </p>
      )}
      <UserDictionary terms={config.userDictionary ?? []} onChange={saveTerms} disabled={saving} />
    </div>
  )
}
