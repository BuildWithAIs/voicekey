import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  initialData: {} as Record<string, unknown>,
  lastStoreData: {} as Record<string, unknown>,
}))

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

function getPath(object: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => {
    return isRecord(value) ? value[key] : undefined
  }, object)
}

function setPath(object: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.')
  let target = object
  for (const key of keys.slice(0, -1)) {
    if (!isRecord(target[key])) {
      target[key] = {}
    }
    target = target[key] as Record<string, unknown>
  }
  target[keys[keys.length - 1]] = clone(value)
}

vi.mock('electron-store', () => ({
  default: class MockStore {
    private data: Record<string, unknown>

    constructor(options?: { defaults?: Record<string, unknown> }) {
      this.data = {
        ...clone(options?.defaults ?? {}),
        ...clone(mocks.initialData),
      }
      mocks.lastStoreData = this.data
    }

    get(key: string, defaultValue?: unknown): unknown {
      const value = getPath(this.data, key)
      return value === undefined ? clone(defaultValue) : clone(value)
    }

    set(key: string, value: unknown): void {
      setPath(this.data, key, value)
    }

    clear(): void {
      this.data = {}
      mocks.lastStoreData = this.data
    }
  },
}))

import { DEFAULT_HOTKEYS, LLM_PROVIDERS, STORED_SECRET_PLACEHOLDER } from '../shared/constants'
import type { ASRConfig } from '../shared/types'
import { ConfigManager } from './config-manager'

const encrypted = (value: string): string => `enc:${Buffer.from(value, 'utf8').toString('base64')}`

function createManager(initialData: Record<string, unknown>): ConfigManager {
  mocks.initialData = initialData
  return new ConfigManager()
}

describe('Paste last dictation shortcut', () => {
  it('migrates an older profile and respects a cleared binding', () => {
    const manager = createManager({ hotkey: { pttKey: 'F2', toggleSettings: 'F4' } })
    expect(manager.getHotkeyConfig()).toMatchObject({
      pttKey: 'F2',
      toggleSettings: 'F4',
      pasteLastKey: DEFAULT_HOTKEYS.PASTE_LAST,
    })
    manager.setHotkeyConfig({ pasteLastKey: '' })
    expect(manager.getHotkeyConfig().pasteLastKey).toBe('')
  })

  it('leaves a conflicting existing shortcut in control', () => {
    const manager = createManager({ hotkey: { toggleSettings: DEFAULT_HOTKEYS.PASTE_LAST } })
    expect(manager.getHotkeyConfig().pasteLastKey).toBe('')
    expect(manager.getHotkeyConfig().toggleSettings).toBe(DEFAULT_HOTKEYS.PASTE_LAST)
  })

  it.each([
    'A',
    'Shift+A',
    'Control+V',
    'Command+V',
    'Alt+Shift',
    'Alt+Alt+X',
    'F1+F2',
    'Control+F25',
  ])('rejects unsafe global binding %s before saving', (pasteLastKey) => {
    const manager = createManager({})
    expect(() => manager.setHotkeyConfig({ pasteLastKey })).toThrow()
    expect(manager.getHotkeyConfig().pasteLastKey).toBe(DEFAULT_HOTKEYS.PASTE_LAST)
  })

  it('rejects recording subsets and reordered duplicates', () => {
    const manager = createManager({})
    expect(() =>
      manager.setHotkeyConfig({ pttKey: 'Alt', pasteLastKey: 'Control+Alt+K' }),
    ).toThrow()
    expect(() =>
      manager.setHotkeyConfig({ pttKey: 'Control+V', pasteLastKey: 'Command+Control+V' }),
    ).toThrow()
    expect(() =>
      manager.setHotkeyConfig({
        pttKey: 'F2',
        translateKey: 'Shift+Alt+Z',
        pasteLastKey: 'Alt+Shift+Z',
      }),
    ).toThrow()
    manager.setHotkeyConfig({ pttKey: 'Alt', pasteLastKey: 'F6' })
    expect(manager.getHotkeyConfig().pasteLastKey).toBe('F6')
  })
})

describe('ConfigManager dictation processing flags', () => {
  it('treats refinement and dictation translation as independent triggers', () => {
    const manager = createManager({})

    expect(manager.isDictationProcessingEnabled()).toBe(false)
    manager.setLLMRefineConfig({ translateOutput: true })
    expect(manager.isDictationProcessingEnabled()).toBe(true)
    expect(manager.getLLMRefineConfig().enabled).toBe(false)

    manager.setLLMRefineConfig({ translateOutput: false, enabled: true })
    expect(manager.isDictationProcessingEnabled()).toBe(true)
    manager.setLLMRefineConfig({ enabled: false })
    expect(manager.isDictationProcessingEnabled()).toBe(false)
  })
})

describe('ConfigManager local ASR migration', () => {
  beforeEach(() => {
    mocks.initialData = {}
    mocks.lastStoreData = {}
  })

  it('removes obsolete GLM fields while preserving local audio settings', () => {
    const manager = createManager({
      asr: {
        provider: 'glm',
        region: 'intl',
        apiKey: 'legacy-key',
        apiKeys: { cn: 'cn-key', intl: 'intl-key' },
        endpoint: 'https://example.com/audio/transcriptions',
        language: 'auto',
        lowVolumeMode: false,
        microphoneDeviceId: ' microphone-id ',
        microphoneDeviceLabel: ' Desk microphone ',
      },
    })

    expect(manager.getASRConfig()).toEqual({
      lowVolumeMode: false,
      microphoneDeviceId: 'microphone-id',
      microphoneDeviceLabel: 'Desk microphone',
      streamingEnabled: false,
      classicModel: 'sensevoice',
    })
    expect(getPath(mocks.lastStoreData, 'asr')).toEqual(manager.getASRConfig())
  })

  it('keeps the legacy no-gain behavior when an old config has no gain toggle', () => {
    const manager = createManager({
      asr: {
        provider: 'glm',
        region: 'cn',
        apiKeys: { cn: 'old-key', intl: '' },
      },
    })

    expect(manager.getASRConfig().lowVolumeMode).toBe(false)
  })

  it('uses local ASR defaults for a fresh configuration', () => {
    const manager = createManager({})

    expect(manager.getASRConfig()).toEqual({
      lowVolumeMode: false,
      microphoneDeviceId: '',
      microphoneDeviceLabel: '',
      streamingEnabled: false,
      classicModel: 'sensevoice',
    })
  })

  it('persists only supported local audio settings', () => {
    const manager = createManager({})

    manager.setASRConfig({
      provider: 'glm',
      apiKeys: { cn: 'injected-key', intl: '' },
      lowVolumeMode: false,
      microphoneDeviceId: 'device-1',
      microphoneDeviceLabel: 'USB microphone',
      streamingEnabled: false,
    } as unknown as Partial<ASRConfig>)

    expect(getPath(mocks.lastStoreData, 'asr')).toEqual({
      lowVolumeMode: false,
      microphoneDeviceId: 'device-1',
      microphoneDeviceLabel: 'USB microphone',
      streamingEnabled: false,
      classicModel: 'sensevoice',
    })
  })

  it('persists the mutually exclusive streaming recognition selection', () => {
    const manager = createManager({})

    manager.setASRConfig({ streamingEnabled: true })

    expect(getPath(mocks.lastStoreData, 'asr')).toEqual({
      lowVolumeMode: false,
      microphoneDeviceId: '',
      microphoneDeviceLabel: '',
      streamingEnabled: true,
      classicModel: 'sensevoice',
    })
  })

  it('persists classicModel selection and rejects unknown model identifiers', () => {
    const manager = createManager({})

    manager.setASRConfig({ classicModel: 'qwen3-asr' })
    expect(manager.getASRConfig().classicModel).toBe('qwen3-asr')

    manager.setASRConfig({
      classicModel: 'unknown-model',
    } as unknown as Partial<ASRConfig>)
    expect(manager.getASRConfig().classicModel).toBe('qwen3-asr')
  })
})

describe('ConfigManager LLM API key storage without system Keychain', () => {
  beforeEach(() => {
    mocks.initialData = {}
    mocks.lastStoreData = {}
  })

  it('uses plaintext keys in the main process while masking them from the renderer', () => {
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        openai: { apiKey: 'openai-key', model: LLM_PROVIDERS.DEFAULT_OPENAI_MODEL },
        anthropic: { apiKey: 'anthropic-key', model: LLM_PROVIDERS.DEFAULT_ANTHROPIC_MODEL },
        deepseek: { apiKey: 'llm-key', model: 'deepseek-flash' },
        openrouter: { apiKey: 'openrouter-key', model: LLM_PROVIDERS.DEFAULT_OPENROUTER_MODEL },
        custom: {
          endpoint: 'https://example.com/v1',
          apiKey: 'custom-key',
          model: 'example-model',
        },
      },
    })

    const rendererConfig = manager.getConfig()

    expect(rendererConfig.llmRefine.openai.apiKey).toBe(STORED_SECRET_PLACEHOLDER)
    expect(rendererConfig.llmRefine.anthropic.apiKey).toBe(STORED_SECRET_PLACEHOLDER)
    expect(rendererConfig.llmRefine.deepseek.apiKey).toBe(STORED_SECRET_PLACEHOLDER)
    expect(manager.getLLMRefineConfig().deepseek.apiKey).toBe('llm-key')
    expect(manager.getConfigSecret({ scope: 'llm-refine', provider: 'openai' })).toBe('openai-key')
    expect(manager.getConfigSecret({ scope: 'llm-refine', provider: 'anthropic' })).toBe(
      'anthropic-key',
    )
    expect(manager.getConfigSecret({ scope: 'llm-refine', provider: 'deepseek' })).toBe('llm-key')
    expect(manager.getConfigSecret({ scope: 'llm-refine', provider: 'openrouter' })).toBe(
      'openrouter-key',
    )
    expect(manager.getConfigSecret({ scope: 'llm-refine', provider: 'custom-compatible' })).toBe(
      'custom-key',
    )
  })

  it('preserves the Anthropic key across autosaves, connection tests and provider changes', () => {
    const manager = createManager({})
    manager.setLLMRefineConfig({
      provider: 'anthropic',
      anthropic: { apiKey: 'anthropic-key', model: 'claude-haiku-5-5' },
    })
    const masked = manager.getConfig().llmRefine
    expect(masked.apiKey).toBe(STORED_SECRET_PLACEHOLDER)
    expect(masked.anthropic.apiKey).toBe(STORED_SECRET_PLACEHOLDER)
    expect(manager.resolveLLMRefineConfig(masked).apiKey).toBe('anthropic-key')

    manager.setLLMRefineConfig(masked)
    manager.setLLMRefineConfig({ provider: 'deepseek' })
    manager.setLLMRefineConfig({ provider: 'anthropic' })
    expect(manager.getLLMRefineConfig().apiKey).toBe('anthropic-key')
    expect(manager.getConfig().llmRefine.apiKey).toBe(STORED_SECRET_PLACEHOLDER)
    expect(manager.getConfig().llmRefine.deepseek.apiKey).toBe('')
  })

  it('never treats legacy safeStorage ciphertext as an API key', () => {
    const llmCipherText = encrypted('llm-key')
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        deepseek: { apiKey: llmCipherText, model: 'deepseek-flash' },
      },
    })

    const rendererConfig = manager.getConfig()

    expect(rendererConfig.llmRefine.deepseek.apiKey).toBe('')
    expect(manager.getLLMRefineConfig().deepseek.apiKey).toBe('')
    expect(manager.getConfigSecret({ scope: 'llm-refine', provider: 'deepseek' })).toBe('')
    expect(manager.resolveLLMRefineConfig(rendererConfig.llmRefine).deepseek.apiKey).toBe('')
    expect(getPath(mocks.lastStoreData, 'llmRefine.deepseek.apiKey')).toBe(llmCipherText)
  })

  it('preserves legacy ciphertext during unrelated autosaves', () => {
    const llmCipherText = encrypted('llm-key')
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        translateOutput: false,
        openai: {
          apiKey: encrypted('openai-key'),
          model: LLM_PROVIDERS.DEFAULT_OPENAI_MODEL,
        },
        deepseek: { apiKey: llmCipherText, model: 'deepseek-flash' },
        openrouter: { apiKey: encrypted('openrouter-key'), model: 'openai/gpt-4o-mini' },
        custom: {
          endpoint: 'https://example.com/v1',
          apiKey: encrypted('custom-key'),
          model: 'example-model',
        },
      },
    })
    const rendererConfig = manager.getConfig()

    manager.setLLMRefineConfig({ ...rendererConfig.llmRefine, translateOutput: true })

    expect(getPath(mocks.lastStoreData, 'llmRefine.deepseek.apiKey')).toBe(llmCipherText)
    expect(getPath(mocks.lastStoreData, 'llmRefine.openai.apiKey')).toBe(encrypted('openai-key'))
    expect(getPath(mocks.lastStoreData, 'llmRefine.openrouter.apiKey')).toBe(
      encrypted('openrouter-key'),
    )
    expect(rendererConfig.llmRefine.openrouter.model).toBe(LLM_PROVIDERS.DEFAULT_OPENROUTER_MODEL)
    expect(getPath(mocks.lastStoreData, 'llmRefine.custom.apiKey')).toBe(encrypted('custom-key'))
  })

  it('preserves plaintext keys when renderer autosave echoes the masked placeholder', () => {
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        translateOutput: false,
        deepseek: { apiKey: 'llm-key', model: 'deepseek-flash' },
      },
    })
    const rendererConfig = manager.getConfig()

    manager.setLLMRefineConfig({ ...rendererConfig.llmRefine, translateOutput: true })

    expect(getPath(mocks.lastStoreData, 'llmRefine.deepseek.apiKey')).toBe('llm-key')
  })

  it('replaces legacy ciphertext with a newly entered plaintext key', () => {
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        deepseek: { apiKey: encrypted('old-llm-key'), model: 'deepseek-flash' },
      },
    })

    manager.setLLMRefineConfig({
      deepseek: { apiKey: 'new-llm-key', model: 'deepseek-flash' },
    })

    expect(getPath(mocks.lastStoreData, 'llmRefine.deepseek.apiKey')).toBe('new-llm-key')
  })

  it('recovers a legacy plaintext LLM alias instead of unreadable provider ciphertext', () => {
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        apiKey: 'recoverable-llm-key',
        deepseek: {
          apiKey: encrypted('unreadable-llm-key'),
          model: 'deepseek-flash',
        },
      },
    })

    expect(manager.getLLMRefineConfig().deepseek.apiKey).toBe('recoverable-llm-key')
    expect(manager.getConfig().llmRefine.deepseek.apiKey).toBe(STORED_SECRET_PLACEHOLDER)
    expect(getPath(mocks.lastStoreData, 'llmRefine.deepseek.apiKey')).toBe('recoverable-llm-key')
  })

  it('resolves renderer placeholders only inside the main process for connection tests', () => {
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        deepseek: { apiKey: 'llm-key', model: 'deepseek-flash' },
      },
    })
    const rendererConfig = manager.getConfig()

    expect(manager.resolveLLMRefineConfig(rendererConfig.llmRefine).deepseek.apiKey).toBe('llm-key')
  })

  it('allows a plaintext key to be explicitly cleared', () => {
    const manager = createManager({
      llmRefine: {
        enabled: true,
        provider: 'deepseek',
        deepseek: { apiKey: 'llm-key', model: 'deepseek-flash' },
      },
    })

    manager.setLLMRefineConfig({
      deepseek: { apiKey: '', model: 'deepseek-flash' },
    })

    expect(getPath(mocks.lastStoreData, 'llmRefine.deepseek.apiKey')).toBe('')
  })
})

describe('ConfigManager user dictionary', () => {
  it('defaults old installations to an empty dictionary and persists normalized entries', () => {
    const manager = createManager({})
    expect(manager.getConfig().userDictionary).toEqual([])
    manager.setUserDictionary([' 张小明 ', 'Voice Key', 'Voice Key'])
    expect(manager.getConfig().userDictionary).toEqual(['张小明', 'Voice Key'])
    expect(createManager(mocks.lastStoreData).getUserDictionary()).toEqual(['张小明', 'Voice Key'])
    manager.setUserDictionary([])
    expect(manager.getUserDictionary()).toEqual([])
  })

  it('rejects malformed updates without erasing existing entries', () => {
    const manager = createManager({ userDictionary: ['张小明'] })
    expect(() => manager.setUserDictionary(['injected\n:99'])).toThrow()
    expect(manager.getUserDictionary()).toEqual(['张小明'])
  })

  it('tolerates corrupt stored dictionary data without breaking settings', () => {
    expect(createManager({ userDictionary: 'invalid' }).getUserDictionary()).toEqual([])
  })
})
