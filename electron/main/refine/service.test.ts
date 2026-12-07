import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultLLMRefineConfig, normalizeLLMRefineConfig } from '../../shared/llm-config'
import { requestChatCompletion } from './openai-client'
import { RefineService } from './service'

vi.mock('./openai-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('./openai-client')>()
  return {
    ...original,
    requestChatCompletion: vi.fn(),
  }
})

const requestChatCompletionMock = vi.mocked(requestChatCompletion)

function createService(
  flags: { enabled?: boolean; translateOutput?: boolean; terms?: string[] } = {},
) {
  const config = normalizeLLMRefineConfig({
    ...defaultLLMRefineConfig,
    enabled: flags.enabled ?? true,
    translateOutput: flags.translateOutput ?? false,
    provider: 'deepseek',
    deepseek: {
      ...defaultLLMRefineConfig.deepseek,
      apiKey: 'test-key',
    },
  })

  return new RefineService({
    getRefineConfig: () => config,
    getTargetLanguage: () => 'english',
    getUserDictionary: () => flags.terms ?? [],
  })
}

describe('RefineService dictation requests', () => {
  beforeEach(() => {
    requestChatCompletionMock.mockReset()
    requestChatCompletionMock.mockResolvedValue({
      choices: [{ message: { content: 'https://GitHub.com/OpenAI' } }],
    })
  })

  it('includes the latest personal spellings in the existing single LLM request', async () => {
    const terms = ['张小明', 'Voice Key']
    const service = createService({ terms })
    await service.refineText('张晓明在用 voice key')
    const prompt = requestChatCompletionMock.mock.calls[0]?.[2].messages[0].content
    expect(prompt).toContain('张小明')
    expect(prompt).toContain('Voice Key')
    expect(requestChatCompletionMock).toHaveBeenCalledTimes(1)
    terms.splice(0, terms.length, '新术语')
    await service.refineText('新术语')
    const nextPrompt = requestChatCompletionMock.mock.calls[1]?.[2].messages[0].content
    expect(nextPrompt).toContain('新术语')
    expect(nextPrompt).not.toContain('张小明')
  })

  it('does not turn on cloud processing just because the dictionary is populated', async () => {
    const service = createService({ enabled: false, terms: ['张小明'] })
    await expect(service.refineText('张晓明')).resolves.toBe('张晓明')
    expect(requestChatCompletionMock).not.toHaveBeenCalled()
  })

  it('does not skip cloud refinement for a short transcript', async () => {
    const service = createService()

    await expect(service.refineText('githab')).resolves.toBe('https://GitHub.com/OpenAI')
    expect(requestChatCompletionMock).toHaveBeenCalledTimes(1)
  })

  it('explicitly disables thinking and wraps raw speech in transcript tags', async () => {
    const service = createService()
    const raw = '这是一段需要整理的长文本，但不应该触发推理模式。'

    await service.refineText(raw)

    const payload = requestChatCompletionMock.mock.calls[0]?.[2]
    expect(payload).toMatchObject({
      thinking: { type: 'disabled' },
    })
    expect(payload?.messages[1]).toEqual({
      role: 'user',
      content: expect.stringContaining(`<transcript>\n${raw}\n</transcript>`),
    })
    expect(requestChatCompletionMock).toHaveBeenCalledTimes(1)
  })

  it('cleans up and translates dictation when only translation is enabled', async () => {
    const service = createService({ enabled: false, translateOutput: true })

    expect(service.isEnabled()).toBe(true)
    expect(service.isDictationTranslationEnabled()).toBe(true)
    await service.refineText('嗯，我想说这个方案可以做。')

    expect(requestChatCompletionMock).toHaveBeenCalledTimes(1)
    const payload = requestChatCompletionMock.mock.calls[0]?.[2]
    expect(payload).toMatchObject({
      messages: expect.arrayContaining([
        expect.objectContaining({
          content: expect.stringContaining(
            'First apply the refinement steps above, then translate',
          ),
        }),
      ]),
    })
    expect(payload).toMatchObject({
      messages: expect.arrayContaining([
        expect.objectContaining({ content: expect.stringContaining('only in English') }),
      ]),
    })
  })

  it('skips the LLM when both dictation options are disabled', async () => {
    const service = createService({ enabled: false, translateOutput: false })

    expect(service.isEnabled()).toBe(false)
    expect(service.isDictationTranslationEnabled()).toBe(false)
    await expect(service.refineText('raw transcript')).resolves.toBe('raw transcript')
    expect(requestChatCompletionMock).not.toHaveBeenCalled()
  })
})

describe('RefineService TokenDance attribution', () => {
  beforeEach(() => {
    requestChatCompletionMock.mockReset()
    requestChatCompletionMock.mockResolvedValue({
      choices: [{ message: { content: 'polished text' } }],
    })
  })

  it('sends the X-App-URL attribution header for TokenDance connections', async () => {
    const config = normalizeLLMRefineConfig({
      ...defaultLLMRefineConfig,
      enabled: true,
      provider: 'tokendance',
      tokendance: {
        ...defaultLLMRefineConfig.tokendance,
        apiKey: 'td-key',
      },
    })
    const service = new RefineService({
      getRefineConfig: () => config,
      getTargetLanguage: () => 'en',
    })

    await service.refineText('hello world')

    expect(requestChatCompletionMock).toHaveBeenCalledTimes(1)
    expect(requestChatCompletionMock.mock.calls[0]?.[0]).toBe(
      'https://tokendance.space/gateway/v1/chat/completions',
    )
    expect(requestChatCompletionMock.mock.calls[0]?.[4]).toEqual({
      'X-App-URL': 'https://voicekey.buildwithais.com/',
    })
  })
})

describe('RefineService Haiku 5.5 requests', () => {
  beforeEach(() => {
    requestChatCompletionMock.mockReset()
    requestChatCompletionMock.mockResolvedValue({ choices: [{ message: { content: 'polished' } }] })
  })

  it.each(['anthropic', 'openrouter'] as const)(
    'uses the %s protocol and disables thinking for refinement and connection tests',
    async (provider) => {
      const config = normalizeLLMRefineConfig({
        enabled: true,
        provider,
        anthropic: { apiKey: 'anthropic-key', model: 'claude-haiku-5-5' },
        openrouter: { apiKey: 'router-key', model: 'anthropic/claude-haiku-5.5' },
      })
      const service = new RefineService({
        getRefineConfig: () => config,
        getTargetLanguage: () => 'en',
      })

      await expect(service.refineText('raw transcript')).resolves.toBe('polished')
      await expect(service.testConnection(config)).resolves.toEqual({ ok: true })

      expect(requestChatCompletionMock).toHaveBeenCalledTimes(2)
      for (const [endpoint, apiKey, payload, , , requestProvider] of requestChatCompletionMock.mock
        .calls) {
        expect(requestProvider).toBe(provider)
        expect(endpoint).toBe(
          provider === 'anthropic'
            ? 'https://api.anthropic.com/v1/messages'
            : 'https://openrouter.ai/api/v1/chat/completions',
        )
        expect(apiKey).toBe(provider === 'anthropic' ? 'anthropic-key' : 'router-key')
        expect(payload).toMatchObject(
          provider === 'anthropic'
            ? { model: 'claude-haiku-5-5', thinking: { type: 'disabled' } }
            : { model: 'anthropic/claude-haiku-5.5', reasoning: { enabled: false, exclude: true } },
        )
      }
    },
  )
})
