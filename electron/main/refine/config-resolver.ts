import { buildRefineSystemPrompt, OPENAI_CHAT } from '../../shared/constants'
import {
  buildLLMRequestEndpoint,
  resolveLLMConnection,
  type ResolvedLLMConnection,
} from '../../shared/llm-config'
import { normalizeRefineBaseUrl } from '../../shared/refine-url'
import type { LLMRefineConfig } from '../../shared/types'

export interface ValidatedLLMConnection {
  endpoint: string
  apiKey: string
  model: string
  connection: ResolvedLLMConnection
}

export interface ResolvedRefineRequestConfig extends ValidatedLLMConnection {
  timeoutMs: number
  systemPrompt: string
}

export interface ResolveRefineRequestConfigOptions {
  glossaryTerms?: readonly string[]
  /** Shared translation target language, used when refineConfig.translateOutput is enabled. */
  targetLanguage?: string
}

export function resolveValidatedLLMConnection(
  refineConfig: LLMRefineConfig,
): ValidatedLLMConnection | null {
  const connection = resolveLLMConnection(refineConfig)
  const baseUrl = normalizeRefineBaseUrl(connection.endpoint)
  const endpoint = buildLLMRequestEndpoint(connection)
  const model = connection.model.trim()
  const apiKey = connection.apiKey.trim()

  if (!baseUrl || !endpoint || !model || !apiKey) return null

  return {
    endpoint,
    model,
    apiKey,
    connection: { ...connection, endpoint, model, apiKey },
  }
}

export function resolveRefineRequestConfig(
  refineConfig: LLMRefineConfig,
  options: ResolveRefineRequestConfigOptions = {},
): ResolvedRefineRequestConfig | null {
  const validated = resolveValidatedLLMConnection(refineConfig)
  if (!validated) return null

  return {
    ...validated,
    timeoutMs: OPENAI_CHAT.TIMEOUT_MS,
    systemPrompt: buildRefineSystemPrompt({
      glossaryTerms: options.glossaryTerms,
      translateOutput: refineConfig.translateOutput,
      targetLanguage: options.targetLanguage,
    }),
  }
}
