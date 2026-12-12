import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TRANSLATION } from '@electron/shared/constants'
import type { LanguageSetting } from '@electron/shared/i18n'
import { defaultLLMRefineConfig, normalizeLLMRefineConfig } from '@electron/shared/llm-config'
import type { AppConfig, LLMRefineConfig, TranslationConfig } from '@electron/shared/types'
import { validateHotkey } from '@/lib/hotkey-utils'
import {
  applyPersistedSecretState,
  isRefineConfigComplete,
  normalizeRendererConfig,
} from '../settings-config'
import type { SaveStatus } from './primitives'

export const AUTO_SAVE_DELAY_MS = 700

const INITIAL_CONFIG: AppConfig = {
  app: { language: 'system' },
  asr: {
    lowVolumeMode: false,
    microphoneDeviceId: '',
    microphoneDeviceLabel: '',
    streamingEnabled: false,
    classicModel: 'sensevoice',
  },
  llmRefine: defaultLLMRefineConfig,
  hotkey: { pttKey: '', toggleSettings: '', translateKey: '' },
  translation: { enabled: TRANSLATION.ENABLED, targetLanguage: TRANSLATION.TARGET_LANGUAGE },
}

const isAppDirty = (a: AppConfig['app'], b: AppConfig['app']) =>
  (a.autoLaunch ?? false) !== (b.autoLaunch ?? false)

const isAsrDirty = (a: AppConfig['asr'], b: AppConfig['asr']) =>
  (a.lowVolumeMode ?? false) !== (b.lowVolumeMode ?? false) ||
  (a.streamingEnabled ?? false) !== (b.streamingEnabled ?? false) ||
  (a.classicModel ?? 'sensevoice') !== (b.classicModel ?? 'sensevoice') ||
  (a.microphoneDeviceId ?? '') !== (b.microphoneDeviceId ?? '') ||
  (a.microphoneDeviceLabel ?? '') !== (b.microphoneDeviceLabel ?? '')

export const isLlmRefineDirty = (a: LLMRefineConfig, b: LLMRefineConfig) =>
  JSON.stringify(normalizeLLMRefineConfig(a)) !== JSON.stringify(normalizeLLMRefineConfig(b))

export const isHotkeyDirty = (a: AppConfig['hotkey'], b: AppConfig['hotkey']) =>
  a.pttKey !== b.pttKey ||
  a.toggleSettings !== b.toggleSettings ||
  a.translateKey !== b.translateKey

const isTranslationDirty = (a: TranslationConfig, b: TranslationConfig) =>
  a.enabled !== b.enabled || a.targetLanguage !== b.targetLanguage

function hasPendingConfigChanges(current: AppConfig, original: AppConfig): boolean {
  return (
    isAppDirty(current.app, original.app) ||
    isAsrDirty(current.asr, original.asr) ||
    isLlmRefineDirty(current.llmRefine, original.llmRefine) ||
    isHotkeyDirty(current.hotkey, original.hotkey) ||
    isTranslationDirty(current.translation, original.translation)
  )
}

function mergeConfigPatch(config: AppConfig, patch: Partial<AppConfig>): AppConfig {
  return {
    ...config,
    app: patch.app ? { ...config.app, ...patch.app } : config.app,
    asr: patch.asr ? { ...config.asr, ...patch.asr } : config.asr,
    llmRefine: patch.llmRefine
      ? normalizeLLMRefineConfig({ ...config.llmRefine, ...patch.llmRefine })
      : config.llmRefine,
    hotkey: patch.hotkey ? { ...config.hotkey, ...patch.hotkey } : config.hotkey,
    translation: patch.translation
      ? { ...config.translation, ...patch.translation }
      : config.translation,
  }
}

export function useSettingsAutoSave(options: {
  onConfigLoaded?: () => void
  onConfigPersisted?: () => void
}) {
  const { t } = useTranslation()
  const [config, setConfigState] = useState<AppConfig>(INITIAL_CONFIG)
  const [originalConfig, setOriginalConfigState] = useState<AppConfig | null>(null)
  const [isConfigLoading, setIsConfigLoading] = useState(true)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(null)

  const hasLoadedRef = useRef(false)
  const latestConfigRef = useRef(config)
  const latestOriginalConfigRef = useRef<AppConfig | null>(null)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isAutoSavingRef = useRef(false)
  const shouldRunAgainRef = useRef(false)
  const flushAutoSaveRef = useRef<() => Promise<void>>(async () => {})
  const optionsRef = useRef(options)
  optionsRef.current = options

  const setConfig = useCallback((updater: AppConfig | ((prev: AppConfig) => AppConfig)) => {
    setConfigState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      latestConfigRef.current = next
      return next
    })
  }, [])

  const commitOriginalConfig = useCallback(
    (updater: AppConfig | null | ((prev: AppConfig | null) => AppConfig | null)) => {
      setOriginalConfigState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater
        latestOriginalConfigRef.current = next
        return next
      })
    },
    [],
  )

  const clearAutoSaveTimer = useCallback(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = null
    }
  }, [])

  const getHotkeyErrorMessage = useCallback(
    (hotkey: AppConfig['hotkey']): string | null => {
      const validations = [
        validateHotkey(hotkey.pttKey, { allowModifierOnly: true }),
        validateHotkey(hotkey.toggleSettings, { allowModifierOnly: false }),
        validateHotkey(hotkey.translateKey, { allowModifierOnly: false }),
      ]
      const keys = [hotkey.pttKey, hotkey.toggleSettings, hotkey.translateKey]
      if (validations.some((v) => !v.valid) || new Set(keys).size !== keys.length) {
        return t('settings.result.hotkeyInvalid')
      }
      return null
    },
    [t],
  )

  const getRefineErrorMessage = useCallback(
    (refineConfig: LLMRefineConfig): string | null =>
      (refineConfig.enabled || refineConfig.translateOutput) &&
      !isRefineConfigComplete(refineConfig)
        ? t('settings.result.refineConfigRequired')
        : null,
    [t],
  )

  useEffect(() => {
    if (hasLoadedRef.current) return
    hasLoadedRef.current = true
    void window.electronAPI
      .getConfig()
      .then((loaded) => {
        const normalized = normalizeRendererConfig(loaded)
        optionsRef.current.onConfigLoaded?.()
        setConfig(normalized)
        commitOriginalConfig(normalized)
      })
      .catch((error) => console.error('Failed to load config:', error))
      .finally(() => setIsConfigLoading(false))
  }, [commitOriginalConfig, setConfig])

  const flushAutoSave = useCallback(async () => {
    clearAutoSaveTimer()
    if (isAutoSavingRef.current) {
      shouldRunAgainRef.current = true
      return
    }

    const current = latestConfigRef.current
    const original = latestOriginalConfigRef.current
    if (!original) return

    const normalizedRefine = normalizeLLMRefineConfig(current.llmRefine)
    const refineDirty = isLlmRefineDirty(normalizedRefine, original.llmRefine)
    const hotkeyDirty = isHotkeyDirty(current.hotkey, original.hotkey)
    const refineError = refineDirty ? getRefineErrorMessage(normalizedRefine) : null
    const hotkeyError = hotkeyDirty ? getHotkeyErrorMessage(current.hotkey) : null

    const patch: Partial<AppConfig> = {}
    if (isAppDirty(current.app, original.app)) {
      patch.app = { language: current.app.language, autoLaunch: current.app.autoLaunch ?? false }
    }
    if (isAsrDirty(current.asr, original.asr)) patch.asr = current.asr
    if (refineDirty && !refineError) patch.llmRefine = normalizedRefine
    if (hotkeyDirty && !hotkeyError) patch.hotkey = current.hotkey
    if (isTranslationDirty(current.translation, original.translation)) {
      patch.translation = current.translation
    }

    const invalidMessage = hotkeyError ?? refineError
    if (Object.keys(patch).length === 0) {
      if (invalidMessage) setSaveStatus({ state: 'invalid', message: invalidMessage })
      return
    }

    isAutoSavingRef.current = true
    shouldRunAgainRef.current = false
    setSaveStatus({ state: 'saving', message: t('settings.autoSave.saving') })

    try {
      await window.electronAPI.setConfig(patch)
      try {
        const persisted = normalizeRendererConfig(await window.electronAPI.getConfig())
        commitOriginalConfig(persisted)
        setConfig((prev) => applyPersistedSecretState(prev, patch, persisted))
      } catch (reloadError) {
        console.error('Failed to refresh masked config after save:', reloadError)
        commitOriginalConfig((prev) => (prev ? mergeConfigPatch(prev, patch) : prev))
      }

      optionsRef.current.onConfigPersisted?.()
      setSaveStatus(
        invalidMessage
          ? { state: 'invalid', message: invalidMessage }
          : { state: 'success', message: t('settings.autoSave.saved') },
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : t('common.unknownError')
      setSaveStatus({ state: 'error', message: t('settings.autoSave.error', { message }) })
    } finally {
      isAutoSavingRef.current = false
      if (shouldRunAgainRef.current) {
        shouldRunAgainRef.current = false
        void flushAutoSaveRef.current()
      }
    }
  }, [
    clearAutoSaveTimer,
    commitOriginalConfig,
    getHotkeyErrorMessage,
    getRefineErrorMessage,
    setConfig,
    t,
  ])

  flushAutoSaveRef.current = flushAutoSave

  useEffect(() => {
    if (isConfigLoading || !originalConfig || !hasPendingConfigChanges(config, originalConfig)) {
      return
    }
    clearAutoSaveTimer()
    autoSaveTimerRef.current = setTimeout(() => {
      void flushAutoSaveRef.current()
    }, AUTO_SAVE_DELAY_MS)
    return clearAutoSaveTimer
  }, [clearAutoSaveTimer, config, isConfigLoading, originalConfig])

  useEffect(() => {
    return () => {
      clearAutoSaveTimer()
      if (
        !isConfigLoading &&
        latestOriginalConfigRef.current &&
        hasPendingConfigChanges(latestConfigRef.current, latestOriginalConfigRef.current)
      ) {
        void flushAutoSaveRef.current()
      }
    }
  }, [clearAutoSaveTimer, isConfigLoading])

  const handleAppLanguageChange = (value: string) => {
    const language = value as LanguageSetting
    setConfig((prev) => ({ ...prev, app: { ...prev.app, language } }))
    commitOriginalConfig((prev) => (prev ? { ...prev, app: { ...prev.app, language } } : prev))
    setSaveStatus({ state: 'saving', message: t('settings.autoSave.saving') })
    void window.electronAPI
      .setConfig({ app: { language } })
      .then(() => setSaveStatus({ state: 'success', message: t('settings.autoSave.saved') }))
      .catch((error) => {
        console.error('Failed to persist app language:', error)
        const message = error instanceof Error ? error.message : t('common.unknownError')
        setSaveStatus({ state: 'error', message: t('settings.autoSave.error', { message }) })
      })
  }

  return {
    config,
    setConfig,
    originalConfig,
    commitOriginalConfig,
    latestConfigRef,
    isConfigLoading,
    saveStatus,
    hasPendingChanges: originalConfig && hasPendingConfigChanges(config, originalConfig),
    setSaveStatus,
    clearAutoSaveTimer,
    flushAutoSave,
    handleAppLanguageChange,
    getHotkeyErrorMessage,
    getRefineErrorMessage,
  }
}
