import { LLM_PROVIDERS, LLM_REFINE } from './constants'
import { buildRefineChatEndpoint, normalizeRefineBaseUrl } from './refine-url'
import type {
  CustomCompatibleLLMConfig,
  LLMProvider,
  LLMRefineConfig,
  OpenRouterModel,
} from './types'

export interface ResolvedLLMConnection {
  provider: LLMProvider
  endpoint: string
  apiKey: string
  model: string
}

export const LLM_PROVIDER_CONFIG_KEYS = [
  'openai',
  'anthropic',
  'deepseek',
  'openrouter',
  'tokendance',
  'custom',
] as const

export type LLMProviderConfigKey = (typeof LLM_PROVIDER_CONFIG_KEYS)[number]

const BUILT_IN_PROVIDERS = {
  openai: {
    endpoint: LLM_PROVIDERS.OPENAI_ENDPOINT,
    host: 'api.openai.com',
    defaultModel: LLM_PROVIDERS.DEFAULT_OPENAI_MODEL,
    normalizeModel: (model: string) =>
      model === LLM_PROVIDERS.DEFAULT_OPENAI_MODEL ? model : LLM_PROVIDERS.DEFAULT_OPENAI_MODEL,
  },
  anthropic: {
    endpoint: LLM_PROVIDERS.ANTHROPIC_ENDPOINT,
    host: 'api.anthropic.com',
    defaultModel: LLM_PROVIDERS.DEFAULT_ANTHROPIC_MODEL,
    normalizeModel: () => LLM_PROVIDERS.DEFAULT_ANTHROPIC_MODEL,
  },
  deepseek: {
    endpoint: LLM_PROVIDERS.DEEPSEEK_ENDPOINT,
    host: 'api.deepseek.com',
    defaultModel: LLM_PROVIDERS.DEFAULT_DEEPSEEK_MODEL,
    normalizeModel: (model: string) =>
      LLM_PROVIDERS.DEEPSEEK_MODELS.includes(
        model as (typeof LLM_PROVIDERS.DEEPSEEK_MODELS)[number],
      )
        ? (model as LLMRefineConfig['deepseek']['model'])
        : LLM_PROVIDERS.DEFAULT_DEEPSEEK_MODEL,
  },
  openrouter: {
    endpoint: LLM_PROVIDERS.OPENROUTER_ENDPOINT,
    host: 'openrouter.ai',
    defaultModel: LLM_PROVIDERS.DEFAULT_OPENROUTER_MODEL,
    normalizeModel: (model: string): OpenRouterModel => {
      if (model === 'deepseek/deepseek-v4-flash-0731') return 'deepseek/deepseek-v4.1-flash'
      return LLM_PROVIDERS.OPENROUTER_MODELS.some((option) => option.id === model)
        ? (model as OpenRouterModel)
        : LLM_PROVIDERS.DEFAULT_OPENROUTER_MODEL
    },
  },
  tokendance: {
    endpoint: LLM_PROVIDERS.TOKENDANCE_ENDPOINT,
    host: 'tokendance.space',
    defaultModel: LLM_PROVIDERS.DEFAULT_TOKENDANCE_MODEL,
    normalizeModel: (model: string) =>
      LLM_PROVIDERS.TOKENDANCE_MODELS.some((option) => option.id === model)
        ? (model as LLMRefineConfig['tokendance']['model'])
        : LLM_PROVIDERS.DEFAULT_TOKENDANCE_MODEL,
  },
} as const

type BuiltInProvider = keyof typeof BUILT_IN_PROVIDERS
const BUILT_IN_PROVIDER_LIST = Object.keys(BUILT_IN_PROVIDERS) as BuiltInProvider[]

const DEFAULT_CUSTOM_CONFIG: CustomCompatibleLLMConfig = {
  endpoint: LLM_REFINE.ENDPOINT,
  model: LLM_REFINE.MODEL,
  apiKey: LLM_REFINE.API_KEY,
}

export const defaultLLMRefineConfig: LLMRefineConfig = {
  enabled: LLM_REFINE.ENABLED,
  provider: LLM_REFINE.PROVIDER,
  endpoint: BUILT_IN_PROVIDERS.deepseek.endpoint,
  model: BUILT_IN_PROVIDERS.deepseek.defaultModel,
  apiKey: LLM_REFINE.API_KEY,
  translateOutput: LLM_REFINE.TRANSLATE_OUTPUT,
  openai: { apiKey: LLM_REFINE.API_KEY, model: BUILT_IN_PROVIDERS.openai.defaultModel },
  anthropic: { apiKey: LLM_REFINE.API_KEY, model: BUILT_IN_PROVIDERS.anthropic.defaultModel },
  deepseek: { apiKey: LLM_REFINE.API_KEY, model: BUILT_IN_PROVIDERS.deepseek.defaultModel },
  openrouter: { apiKey: LLM_REFINE.API_KEY, model: BUILT_IN_PROVIDERS.openrouter.defaultModel },
  tokendance: { apiKey: LLM_REFINE.API_KEY, model: BUILT_IN_PROVIDERS.tokendance.defaultModel },
  custom: DEFAULT_CUSTOM_CONFIG,
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isLLMProvider(value: unknown): value is LLMProvider {
  return value === 'custom-compatible' || (typeof value === 'string' && value in BUILT_IN_PROVIDERS)
}

export function getLLMProviderConfigKey(provider: LLMProvider): LLMProviderConfigKey {
  return provider === 'custom-compatible' ? 'custom' : provider
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function readTranslateOutputFlag(config?: Record<string, unknown>): boolean {
  for (const key of ['translateOutput', 'translateToEnglish', 'translateChineseToEnglish']) {
    if (typeof config?.[key] === 'boolean') return config[key]
  }
  return defaultLLMRefineConfig.translateOutput
}

function normalizeProvider(value: unknown, rawConfig?: Record<string, unknown>): LLMProvider {
  if (isLLMProvider(value)) return value

  const endpoint = normalizeRefineBaseUrl(readString(rawConfig?.endpoint))
  const lowerEndpoint = endpoint.toLowerCase()
  const matched = BUILT_IN_PROVIDER_LIST.find((p) =>
    lowerEndpoint.includes(BUILT_IN_PROVIDERS[p].host),
  )
  if (matched) return matched

  if (endpoint || readString(rawConfig?.model) || readString(rawConfig?.apiKey)) {
    return 'custom-compatible'
  }
  return LLM_REFINE.PROVIDER
}

function normalizeBuiltInConfig<P extends BuiltInProvider>(
  key: P,
  rawConfig: Record<string, unknown> | undefined,
  provider: LLMProvider,
): LLMRefineConfig[P] {
  const raw = isRecord(rawConfig?.[key]) ? rawConfig[key] : undefined
  const spec = BUILT_IN_PROVIDERS[key]
  const legacyApiKey = provider === key ? rawConfig?.apiKey : undefined
  const legacyModel = provider === key ? rawConfig?.model : undefined
  return {
    apiKey: readString(raw?.apiKey, readString(legacyApiKey, LLM_REFINE.API_KEY)),
    model: spec.normalizeModel(readString(raw?.model ?? legacyModel ?? spec.defaultModel).trim()),
  } as LLMRefineConfig[P]
}

function normalizeCustomConfig(
  rawConfig: Record<string, unknown> | undefined,
  provider: LLMProvider,
): CustomCompatibleLLMConfig {
  const raw = isRecord(rawConfig?.custom) ? rawConfig.custom : undefined
  const fromLegacy = provider === 'custom-compatible' ? rawConfig : undefined
  return {
    endpoint: normalizeRefineBaseUrl(
      readString(raw?.endpoint, readString(fromLegacy?.endpoint, DEFAULT_CUSTOM_CONFIG.endpoint)),
    ),
    model: readString(raw?.model, readString(fromLegacy?.model, DEFAULT_CUSTOM_CONFIG.model)),
    apiKey: readString(raw?.apiKey, readString(fromLegacy?.apiKey, DEFAULT_CUSTOM_CONFIG.apiKey)),
  }
}

export function resolveLLMConnection(config: LLMRefineConfig): ResolvedLLMConnection {
  if (config.provider === 'custom-compatible') {
    return {
      provider: 'custom-compatible',
      endpoint: config.custom.endpoint,
      model: config.custom.model,
      apiKey: config.custom.apiKey,
    }
  }
  const providerConfig = config[config.provider]
  return {
    provider: config.provider,
    endpoint: BUILT_IN_PROVIDERS[config.provider].endpoint,
    model: providerConfig.model,
    apiKey: providerConfig.apiKey,
  }
}

export function normalizeLLMRefineConfig(config?: Partial<LLMRefineConfig>): LLMRefineConfig {
  const rawConfig = isRecord(config) ? config : undefined
  const provider = normalizeProvider(rawConfig?.provider, rawConfig)
  const openai = normalizeBuiltInConfig('openai', rawConfig, provider)
  const anthropic = normalizeBuiltInConfig('anthropic', rawConfig, provider)
  const deepseek = normalizeBuiltInConfig('deepseek', rawConfig, provider)
  const openrouter = normalizeBuiltInConfig('openrouter', rawConfig, provider)
  const tokendance = normalizeBuiltInConfig('tokendance', rawConfig, provider)
  const custom = normalizeCustomConfig(rawConfig, provider)

  const normalized: LLMRefineConfig = {
    ...defaultLLMRefineConfig,
    enabled:
      typeof rawConfig?.enabled === 'boolean' ? rawConfig.enabled : defaultLLMRefineConfig.enabled,
    provider,
    translateOutput: readTranslateOutputFlag(rawConfig),
    openai,
    anthropic,
    deepseek,
    openrouter,
    tokendance,
    custom,
  }
  const active = resolveLLMConnection(normalized)
  return {
    ...normalized,
    endpoint: active.endpoint,
    model: active.model,
    apiKey: active.apiKey,
  }
}

export function buildLLMRequestEndpoint(connection: ResolvedLLMConnection): string {
  if (connection.provider === 'anthropic') {
    const baseUrl = connection.endpoint
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/messages$/, '')
    return baseUrl ? `${baseUrl}/messages` : ''
  }
  return buildRefineChatEndpoint(connection.endpoint)
}

/**
 * Per-request app attribution headers. TokenDance attributes calls via the
 * X-App-URL request header, which overrides any App URL stored on the API key.
 */
export function buildLLMAttributionHeaders(
  connection: ResolvedLLMConnection,
): Record<string, string> {
  return connection.provider === 'tokendance'
    ? { 'X-App-URL': LLM_PROVIDERS.TOKENDANCE_APP_URL }
    : {}
}

/**
 * Keep provider-specific switches explicit so reasoning-capable models cannot
 * silently spend time on hidden thinking during refinement or translation.
 */
export function buildDisabledReasoningPayloadFields(
  connection: ResolvedLLMConnection,
): Record<string, unknown> {
  switch (connection.provider) {
    case 'openai':
      return { reasoning_effort: 'none' }
    case 'anthropic':
      return { thinking: { type: 'disabled' }, output_config: { effort: 'low' } }
    case 'deepseek':
      return { thinking: { type: 'disabled' } }
    case 'openrouter':
      return { reasoning: { enabled: false, exclude: true } }
    case 'tokendance':
      return connection.model === 'deepseek-v4.1-flash' ? { thinking: { type: 'disabled' } } : {}
    default:
      return {}
  }
}
