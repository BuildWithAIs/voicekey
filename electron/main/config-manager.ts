import Store from 'electron-store'
import {
  DEFAULT_HOTKEYS,
  MICROPHONE_INPUT,
  STORED_SECRET_PLACEHOLDER,
  TRANSLATION,
} from '../shared/constants'
import {
  defaultLLMRefineConfig,
  getLLMProviderConfigKey,
  isRecord,
  LLM_PROVIDER_CONFIG_KEYS,
  normalizeLLMRefineConfig,
} from '../shared/llm-config'
import type {
  AppConfig,
  AppPreferences,
  ASRConfig,
  ConfigSecretRequest,
  HotkeyConfig,
  LLMRefineConfig,
  TranslationConfig,
} from '../shared/types'
import { normalizeUserDictionary } from '../shared/user-dictionary'
import { pasteHotkeyIssue } from '../shared/paste-hotkey'

const ENCRYPTED_PREFIX = 'enc:'

interface ConfigSchema {
  userDictionary: string[]
  app: AppPreferences
  asr: ASRConfig
  llmRefine: LLMRefineConfig
  hotkey: HotkeyConfig
  translation: TranslationConfig
}

const defaultConfig: ConfigSchema = {
  userDictionary: [],
  app: { language: 'system', autoLaunch: false },
  asr: {
    lowVolumeMode: false,
    microphoneDeviceId: '',
    microphoneDeviceLabel: '',
    streamingEnabled: false,
    classicModel: 'sensevoice',
  },
  llmRefine: defaultLLMRefineConfig,
  hotkey: {
    pttKey: DEFAULT_HOTKEYS.PTT,
    pasteLastKey: DEFAULT_HOTKEYS.PASTE_LAST,
    toggleSettings: DEFAULT_HOTKEYS.SETTINGS,
    translateKey: DEFAULT_HOTKEYS.TRANSLATE,
  },
  translation: {
    enabled: TRANSLATION.ENABLED,
    targetLanguage: TRANSLATION.TARGET_LANGUAGE,
  },
}

const LEGACY_LLM_KEYS = [
  'endpoint',
  'model',
  'apiKey',
  'enabled',
  'reasoning',
  ...LLM_PROVIDER_CONFIG_KEYS,
  'translateOutput',
  'translateToEnglish',
  'translateChineseToEnglish',
]

function readLegacyOpenAICompatibleField(
  config: Record<string, unknown>,
  key: 'endpoint' | 'model' | 'apiKey',
): string {
  const openaiCompatible = isRecord(config.openaiCompatible) ? config.openaiCompatible : undefined
  const value = openaiCompatible?.[key]
  return typeof value === 'string' ? value : defaultLLMRefineConfig[key]
}

function migrateLLMRefineConfig(config: unknown): LLMRefineConfig | null {
  if (typeof config === 'boolean') return defaultLLMRefineConfig
  if (!isRecord(config)) return null

  if ('provider' in config && config.provider !== 'openai-compatible') {
    return normalizeLLMRefineConfig(config as Partial<LLMRefineConfig>)
  }

  if ('provider' in config || 'openaiCompatible' in config) {
    if (config.provider === 'openai-compatible') {
      return normalizeLLMRefineConfig({
        enabled:
          typeof config.enabled === 'boolean' ? config.enabled : defaultLLMRefineConfig.enabled,
        endpoint: readLegacyOpenAICompatibleField(config, 'endpoint'),
        model: readLegacyOpenAICompatibleField(config, 'model'),
        apiKey: readLegacyOpenAICompatibleField(config, 'apiKey'),
      })
    }
    return defaultLLMRefineConfig
  }

  if (LEGACY_LLM_KEYS.some((key) => key in config)) {
    return normalizeLLMRefineConfig(config as Partial<LLMRefineConfig>)
  }

  return null
}

function normalizeConfigString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function isLegacyEncryptedKey(value: string): boolean {
  return value.startsWith(ENCRYPTED_PREFIX)
}

function isUsableStoredKey(value: string): boolean {
  return Boolean(value) && !isLegacyEncryptedKey(value)
}

function normalizeASRConfig(config: unknown, fallback?: ASRConfig): ASRConfig {
  const raw = isRecord(config) ? config : {}
  return {
    lowVolumeMode:
      typeof raw.lowVolumeMode === 'boolean'
        ? raw.lowVolumeMode
        : (fallback?.lowVolumeMode ?? false),
    microphoneDeviceId: normalizeConfigString(
      raw.microphoneDeviceId ?? fallback?.microphoneDeviceId,
      MICROPHONE_INPUT.DEVICE_ID_MAX_LENGTH,
    ),
    microphoneDeviceLabel: normalizeConfigString(
      raw.microphoneDeviceLabel ?? fallback?.microphoneDeviceLabel,
      MICROPHONE_INPUT.DEVICE_LABEL_MAX_LENGTH,
    ),
    streamingEnabled:
      typeof raw.streamingEnabled === 'boolean'
        ? raw.streamingEnabled
        : (fallback?.streamingEnabled ?? false),
    classicModel:
      raw.classicModel === 'qwen3-asr' || raw.classicModel === 'sensevoice'
        ? raw.classicModel
        : (fallback?.classicModel ?? 'sensevoice'),
  }
}

function mapProviderApiKeys(
  config: LLMRefineConfig,
  mapper: (apiKey: string, key: (typeof LLM_PROVIDER_CONFIG_KEYS)[number]) => string,
): LLMRefineConfig {
  const mapped: Partial<LLMRefineConfig> = { ...config, apiKey: '' }
  for (const key of LLM_PROVIDER_CONFIG_KEYS) {
    Object.assign(mapped, {
      [key]: { ...config[key], apiKey: mapper(config[key].apiKey, key) },
    })
  }
  return normalizeLLMRefineConfig(mapped)
}

function mergeProviderConfigs(
  base: LLMRefineConfig,
  patch: Partial<LLMRefineConfig>,
): LLMRefineConfig {
  const merged: Partial<LLMRefineConfig> = { ...base, ...patch }
  for (const key of LLM_PROVIDER_CONFIG_KEYS) {
    if (patch[key]) {
      Object.assign(merged, { [key]: { ...base[key], ...patch[key] } })
    }
  }
  return normalizeLLMRefineConfig(merged)
}

export class ConfigManager {
  private store: Store<ConfigSchema>

  constructor() {
    this.store = new Store<ConfigSchema>({
      defaults: defaultConfig,
      name: 'voice-key-config',
    })
    this.migrate()
  }

  private resolveStoredKey(value: string): string {
    // v0.1.9-v0.1.20 stored safeStorage ciphertext with this prefix. This version deliberately
    // never accesses Keychain, so an old ciphertext stays on disk but cannot be used as an API key.
    return isLegacyEncryptedKey(value) ? '' : value
  }

  private prepareKeyForStorage(plainText: string, storedValue: string): string {
    // CONFIG_GET sends only this marker to the renderer. Preserve the main-process value
    // when an unrelated settings autosave echoes the marker back.
    if (plainText === STORED_SECRET_PLACEHOLDER && storedValue) return storedValue
    // Preserve unreadable legacy safeStorage ciphertext until the user replaces it.
    if (plainText === '' && isLegacyEncryptedKey(storedValue)) return storedValue
    return plainText
  }

  private migrate(): void {
    const asrConfig = this.store.get('asr') as unknown
    if (isRecord(asrConfig)) {
      this.store.set('asr', normalizeASRConfig(asrConfig))
    }

    const llmRefineConfig = this.store.get('llmRefine')
    const migrated = migrateLLMRefineConfig(llmRefineConfig)
    if (migrated) {
      const legacyKey =
        isRecord(llmRefineConfig) && typeof llmRefineConfig.apiKey === 'string'
          ? llmRefineConfig.apiKey
          : ''
      const activeConfig = migrated[getLLMProviderConfigKey(migrated.provider)]
      if (isUsableStoredKey(legacyKey) && !isUsableStoredKey(activeConfig.apiKey)) {
        activeConfig.apiKey = legacyKey
        migrated.apiKey = legacyKey
      }
      this.store.set('llmRefine', migrated)
    }
  }

  getConfig(): AppConfig {
    // Renderer configuration never receives plaintext secrets.
    const stored = normalizeLLMRefineConfig(this.store.get('llmRefine', defaultConfig.llmRefine))
    return {
      userDictionary: this.getUserDictionary(),
      app: this.getAppConfig(),
      asr: this.getASRConfig(),
      llmRefine: mapProviderApiKeys(stored, (apiKey) =>
        isUsableStoredKey(apiKey) ? STORED_SECRET_PLACEHOLDER : '',
      ),
      hotkey: this.getHotkeyConfig(),
      translation: this.getTranslationConfig(),
    }
  }

  getUserDictionary(): string[] {
    try {
      return normalizeUserDictionary(this.store.get('userDictionary', []))
    } catch {
      return []
    }
  }

  setUserDictionary(value: unknown): void {
    this.store.set('userDictionary', normalizeUserDictionary(value))
  }

  getConfigSecret(request: ConfigSecretRequest): string {
    const config = this.getLLMRefineConfig()
    return config[getLLMProviderConfigKey(request.provider)].apiKey
  }

  getAppConfig(): AppPreferences {
    return this.store.get('app', defaultConfig.app)
  }

  setAppConfig(config: Partial<AppPreferences>): void {
    this.store.set('app', { ...this.getAppConfig(), ...config })
  }

  getASRConfig(): ASRConfig {
    return normalizeASRConfig(this.store.get('asr', defaultConfig.asr))
  }

  setASRConfig(config: Partial<ASRConfig>): void {
    this.store.set('asr', normalizeASRConfig(config, this.getASRConfig()))
  }

  getLLMRefineConfig(): LLMRefineConfig {
    const stored = normalizeLLMRefineConfig(this.store.get('llmRefine', defaultConfig.llmRefine))
    return mapProviderApiKeys(stored, (apiKey) => this.resolveStoredKey(apiKey))
  }

  resolveLLMRefineConfig(config: Partial<LLMRefineConfig>): LLMRefineConfig {
    const stored = this.getLLMRefineConfig()
    const merged = mergeProviderConfigs(stored, config)
    return mapProviderApiKeys(merged, (apiKey, key) =>
      apiKey === STORED_SECRET_PLACEHOLDER ? stored[key].apiKey : apiKey,
    )
  }

  setLLMRefineConfig(config: Partial<LLMRefineConfig>): void {
    const stored = normalizeLLMRefineConfig(this.store.get('llmRefine', defaultConfig.llmRefine))
    const merged = mergeProviderConfigs(stored, config)
    this.store.set(
      'llmRefine',
      mapProviderApiKeys(merged, (apiKey, key) =>
        this.prepareKeyForStorage(apiKey, stored[key].apiKey),
      ),
    )
  }

  isDictationProcessingEnabled(): boolean {
    const config = normalizeLLMRefineConfig(this.store.get('llmRefine', defaultConfig.llmRefine))
    return config.enabled || config.translateOutput
  }

  getHotkeyConfig(): HotkeyConfig {
    const config = this.store.get('hotkey', defaultConfig.hotkey)
    const hotkeys = { ...defaultConfig.hotkey }
    for (const key of Object.keys(hotkeys) as (keyof HotkeyConfig)[]) {
      const value = config?.[key]
      if (typeof value === 'string' && (key === 'pasteLastKey' || value.trim())) {
        hotkeys[key] = value
      }
    }
    // Existing custom shortcuts take priority when upgrading an older profile.
    if (pasteHotkeyIssue(hotkeys)) hotkeys.pasteLastKey = ''
    return hotkeys
  }

  setHotkeyConfig(config: Partial<HotkeyConfig>): void {
    const hotkeys = { ...this.getHotkeyConfig(), ...config }
    if (
      Object.entries(hotkeys).some(
        ([name, key]) =>
          !Object.hasOwn(defaultConfig.hotkey, name) ||
          typeof key !== 'string' ||
          key.length > 128 ||
          (name !== 'pasteLastKey' && !key.trim()),
      ) ||
      pasteHotkeyIssue(hotkeys)
    ) {
      throw new Error('Invalid hotkey configuration')
    }
    this.store.set('hotkey', hotkeys)
  }

  getTranslationConfig(): TranslationConfig {
    const config = this.store.get('translation', defaultConfig.translation)
    return {
      enabled:
        typeof config?.enabled === 'boolean' ? config.enabled : defaultConfig.translation.enabled,
      targetLanguage: config?.targetLanguage || defaultConfig.translation.targetLanguage,
    }
  }

  setTranslationConfig(config: Partial<TranslationConfig>): void {
    this.store.set('translation', { ...this.getTranslationConfig(), ...config })
  }
}

export const configManager = new ConfigManager()
