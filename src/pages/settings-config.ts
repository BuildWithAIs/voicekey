import { LLM_REFINE, TRANSLATION } from '@electron/shared/constants'
import {
  LLM_PROVIDER_CONFIG_KEYS,
  normalizeLLMRefineConfig,
  resolveLLMConnection,
} from '@electron/shared/llm-config'
import type { AppConfig, ASRConfig, LLMRefineConfig } from '@electron/shared/types'

export type RefineFeatureFlags = {
  enabled: boolean
  translateOutput: boolean
  translationEnabled: boolean
}

export type MicrophoneDeviceIdentity = {
  deviceId: string
  label: string
}

// Main may enable the first model while a microphone edit is waiting to save.
export function getAsrPatch(current: ASRConfig, saved: ASRConfig): ASRConfig | undefined {
  const patch: ASRConfig = {}
  if ((current.lowVolumeMode ?? false) !== (saved.lowVolumeMode ?? false)) {
    patch.lowVolumeMode = current.lowVolumeMode ?? false
  }
  if (
    (current.streamingEnabled ?? false) !== (saved.streamingEnabled ?? false) ||
    (current.classicModel ?? 'sensevoice') !== (saved.classicModel ?? 'sensevoice')
  ) {
    patch.streamingEnabled = current.streamingEnabled ?? false
    patch.classicModel = current.classicModel ?? 'sensevoice'
  }
  if (
    (current.microphoneDeviceId ?? '') !== (saved.microphoneDeviceId ?? '') ||
    (current.microphoneDeviceLabel ?? '') !== (saved.microphoneDeviceLabel ?? '')
  ) {
    patch.microphoneDeviceId = current.microphoneDeviceId ?? ''
    patch.microphoneDeviceLabel = current.microphoneDeviceLabel ?? ''
  }
  return Object.keys(patch).length ? patch : undefined
}

function normalizeMicrophoneLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * A Chromium media-device ID can change when its origin/salt or the OS audio endpoint changes.
 * Rebind only when the stored ID is gone and one current device has the same exposed label.
 * Duplicate labels intentionally require an explicit user choice.
 */
export function resolveMicrophoneDeviceMigration(
  selectedDeviceId: string,
  selectedDeviceLabel: string,
  devices: MicrophoneDeviceIdentity[],
): MicrophoneDeviceIdentity | null {
  const normalizedDeviceId = selectedDeviceId.trim()
  const normalizedLabel = normalizeMicrophoneLabel(selectedDeviceLabel)
  if (!normalizedDeviceId || !normalizedLabel) return null
  if (devices.some((device) => device.deviceId === normalizedDeviceId)) return null

  const labelMatches = devices.filter(
    (device) => device.deviceId && normalizeMicrophoneLabel(device.label) === normalizedLabel,
  )
  return labelMatches.length === 1 ? labelMatches[0] : null
}

export function isRefineConfigComplete(config: LLMRefineConfig): boolean {
  const connection = resolveLLMConnection(config)
  return Boolean(connection.endpoint.trim() && connection.model.trim() && connection.apiKey.trim())
}

/** Maps a connection fingerprint to the timestamp of its last successful test. */
export type RefineConnectionValidationCache = Map<string, number>

/**
 * Stable identity of the resolved connection. Never log or persist this value: it
 * embeds the renderer-visible API key so that editing any connection field naturally
 * misses the cache and triggers a fresh test.
 */
export function getRefineConnectionFingerprint(config: LLMRefineConfig): string {
  const connection = resolveLLMConnection(config)
  return [connection.provider, connection.endpoint, connection.model, connection.apiKey].join('\n')
}

export function isRefineConnectionCacheFresh(
  cache: RefineConnectionValidationCache,
  fingerprint: string,
  now: number,
): boolean {
  const validatedAt = cache.get(fingerprint)
  if (validatedAt === undefined) return false
  if (now - validatedAt > LLM_REFINE.CONNECTION_CACHE_TTL_MS) {
    cache.delete(fingerprint)
    return false
  }
  return true
}

export function markRefineConnectionValidated(
  cache: RefineConnectionValidationCache,
  fingerprint: string,
  now: number,
): void {
  cache.set(fingerprint, now)
}

export function invalidateRefineConnection(
  cache: RefineConnectionValidationCache,
  fingerprint: string,
): void {
  cache.delete(fingerprint)
}

export function readRefineFeatureFlags(config: AppConfig): RefineFeatureFlags {
  const refine = normalizeLLMRefineConfig(config.llmRefine)
  return {
    enabled: refine.enabled,
    translateOutput: refine.translateOutput,
    translationEnabled: config.translation.enabled,
  }
}

export function anyRefineFeatureOn(flags: RefineFeatureFlags): boolean {
  return flags.enabled || flags.translateOutput || flags.translationEnabled
}

export function applyRefineFeatureFlags(
  config: AppConfig,
  refine: LLMRefineConfig,
  flags: RefineFeatureFlags,
): AppConfig {
  return {
    ...config,
    llmRefine: normalizeLLMRefineConfig({
      ...refine,
      enabled: flags.enabled,
      translateOutput: flags.translateOutput,
    }),
    translation: {
      ...config.translation,
      enabled: flags.translationEnabled,
    },
  }
}

export type ReconcileRefineFeaturesResult = {
  config: AppConfig
  /** Snapshot that should remain in the settings-page ref after this reconcile. */
  snapshot: RefineFeatureFlags | null
  /** True when restored/kept features are on and the new connection should be re-checked. */
  shouldReverifyConnection: boolean
}

/**
 * After a connection-affecting change (provider switch, etc.):
 * - complete target: restore snapshot if present, otherwise keep current feature flags
 * - incomplete target: force features off; snapshot prior flags once so a later complete
 *   target can restore the user's intent
 */
export function reconcileRefineFeaturesAfterConnectionChange(
  prev: AppConfig,
  nextRefine: LLMRefineConfig,
  snapshot: RefineFeatureFlags | null,
): ReconcileRefineFeaturesResult {
  const normalizedNext = normalizeLLMRefineConfig(nextRefine)
  const currentFlags = readRefineFeatureFlags(prev)

  if (isRefineConfigComplete(normalizedNext)) {
    const restoredFlags = snapshot ?? currentFlags
    return {
      config: applyRefineFeatureFlags(prev, normalizedNext, restoredFlags),
      snapshot: null,
      shouldReverifyConnection: anyRefineFeatureOn(restoredFlags),
    }
  }

  const nextSnapshot = snapshot ?? (anyRefineFeatureOn(currentFlags) ? currentFlags : null)

  return {
    config: applyRefineFeatureFlags(prev, normalizedNext, {
      enabled: false,
      translateOutput: false,
      translationEnabled: false,
    }),
    snapshot: nextSnapshot,
    shouldReverifyConnection: false,
  }
}

export function normalizeRendererConfig(loadedConfig: AppConfig): AppConfig {
  return {
    ...loadedConfig,
    asr: {
      ...loadedConfig.asr,
      lowVolumeMode: loadedConfig.asr?.lowVolumeMode ?? false,
      microphoneDeviceId: loadedConfig.asr?.microphoneDeviceId ?? '',
      microphoneDeviceLabel: loadedConfig.asr?.microphoneDeviceLabel ?? '',
      streamingEnabled: loadedConfig.asr?.streamingEnabled ?? false,
      classicModel: loadedConfig.asr?.classicModel === 'qwen3-asr' ? 'qwen3-asr' : 'sensevoice',
    },
    llmRefine: normalizeLLMRefineConfig(loadedConfig.llmRefine),
    translation: {
      enabled: loadedConfig.translation?.enabled ?? TRANSLATION.ENABLED,
      targetLanguage: loadedConfig.translation?.targetLanguage || TRANSLATION.TARGET_LANGUAGE,
    },
  }
}

/**
 * Apply only the persisted secret placeholders after an autosave. Values edited again while the
 * IPC request was in flight are left untouched, so refreshing the masked state cannot lose input.
 */
export function applyPersistedSecretState(
  currentConfig: AppConfig,
  savedPatch: Partial<AppConfig>,
  persistedConfig: AppConfig,
): AppConfig {
  let llmRefine = normalizeLLMRefineConfig(currentConfig.llmRefine)
  if (savedPatch.llmRefine) {
    const savedLLMRefine = normalizeLLMRefineConfig(savedPatch.llmRefine)
    const persistedLLMRefine = normalizeLLMRefineConfig(persistedConfig.llmRefine)
    const nextLLMRefine: Partial<LLMRefineConfig> = { ...llmRefine }

    for (const provider of LLM_PROVIDER_CONFIG_KEYS) {
      const currentKey = llmRefine[provider].apiKey
      Object.assign(nextLLMRefine, {
        [provider]: {
          ...llmRefine[provider],
          apiKey:
            currentKey === savedLLMRefine[provider].apiKey
              ? persistedLLMRefine[provider].apiKey
              : currentKey,
        },
      })
    }
    llmRefine = normalizeLLMRefineConfig(nextLLMRefine)
  }

  return {
    ...currentConfig,
    llmRefine,
  }
}
