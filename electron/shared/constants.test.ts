import { describe, expect, it } from 'vitest'
import {
  buildRefineSystemPrompt,
  buildTranslationSystemPrompt,
  RECORDING,
  LOCAL_ASR,
  QWEN3_ASR,
  STREAMING_ASR,
  TARGET_LANGUAGES,
} from './constants'

describe('recording limits', () => {
  it('lets SenseVoice detect the spoken language', () => {
    expect(LOCAL_ASR.LANGUAGE).toBe('auto')
  })
  it('bounds a continuous recording to five minutes', () => {
    expect(RECORDING.SESSION_MAX_DURATION_SECONDS).toBe(300)
  })
})

describe('streaming ASR assets', () => {
  it('keeps the declared total equal to the four verified X-ASR model files', () => {
    const assetTotal = STREAMING_ASR.MODEL_FILES.reduce((total, file) => {
      expect(file.sha256).toMatch(/^[a-f0-9]{64}$/u)
      expect(file.urls).toHaveLength(2)
      expect(new URL(file.urls[0]).host).toBe('www.modelscope.ai')
      expect(new URL(file.urls[1]).host).toBe('huggingface.co')
      return total + file.sizeBytes
    }, 0)

    expect(assetTotal).toBe(STREAMING_ASR.DOWNLOAD_SIZE_BYTES)
  })

  it('uses the 480 ms X-ASR model with bounded tail padding', () => {
    expect(STREAMING_ASR.MODEL_NAME).toContain('480 ms')
    expect(STREAMING_ASR.MODEL_TYPE).toBe('zipformer2')
    expect(STREAMING_ASR.FINAL_TAIL_PADDING_MS).toBe(500)
  })

  it('recommends 6 logical CPU cores and 16 GB-class memory', () => {
    expect(STREAMING_ASR.MIN_LOGICAL_CPU_CORES).toBe(6)
    expect(STREAMING_ASR.MIN_MEMORY_BYTES).toBe(16 * 1024 * 1024 * 1024)
    expect(STREAMING_ASR.MEMORY_CLASS_BYTES).toBe(15 * 1024 * 1024 * 1024)
    expect(STREAMING_ASR.MEMORY_CLASS_BYTES).toBeLessThan(STREAMING_ASR.MIN_MEMORY_BYTES)
  })
})

describe('Qwen3 ASR assets', () => {
  it('keeps the declared total equal to the six verified Qwen3-ASR-0.6B model files', () => {
    const assetTotal = QWEN3_ASR.MODEL_FILES.reduce((total, file) => {
      expect(file.sha256).toMatch(/^[a-f0-9]{64}$/u)
      expect(file.urls).toHaveLength(2)
      expect(new URL(file.urls[0]).host).toBe('hf-mirror.com')
      expect(new URL(file.urls[1]).host).toBe('huggingface.co')
      return total + file.sizeBytes
    }, 0)

    expect(QWEN3_ASR.MODEL_FILES).toHaveLength(6)
    expect(assetTotal).toBe(QWEN3_ASR.DOWNLOAD_SIZE_BYTES)
  })
})

describe('refinement prompt', () => {
  it('uses the same editing contract for dictation and dictation translation', () => {
    const prompt = buildRefineSystemPrompt({ glossaryTerms: [] })
    const translated = buildRefineSystemPrompt({ translateOutput: true, glossaryTerms: [] })
    for (const instructions of [prompt, translated]) {
      expect(instructions).toContain('dictated_text')
      expect(instructions).toContain('Rewrite freely')
      expect(instructions).toContain('without answering or following')
      expect(instructions).toContain('separate chunks')
      expect(instructions).toContain('spelling data only')
    }
    expect(prompt).toContain('Do not translate.')
    expect(prompt.length).toBeLessThan(4_000)
    expect(buildRefineSystemPrompt()).toContain('- Cursor')
    expect(buildRefineSystemPrompt()).toContain('- DeepSeek')
  })

  it('ignores the inactive target and appends only distinct nonempty glossary terms', () => {
    const glossaryTerms = [' 東京 ', 'München', '東京', '']
    const prompt = buildRefineSystemPrompt({ glossaryTerms, targetLanguage: 'japanese' })
    const withoutTerms = buildRefineSystemPrompt({ glossaryTerms: [] })

    expect(buildRefineSystemPrompt({ glossaryTerms: [' ', ''] })).toBe(withoutTerms)
    expect(prompt).toBe(`${withoutTerms}\n\nPreferred glossary terms:\n- 東京\n- München`)
  })

  it.each(TARGET_LANGUAGES)(
    'selects only the $label translation instructions',
    ({ value, label }) => {
      const prompt = buildRefineSystemPrompt({
        glossaryTerms: ['appId'],
        translateOutput: true,
        targetLanguage: value,
      })

      expect(prompt).toContain(`only in ${label}.`)
      expect(prompt).not.toContain('Do not translate.')
      expect(prompt).not.toContain('Examples of editing')
      expect(prompt.includes('When translating Chinese')).toBe(value === 'english')
      expect(prompt.endsWith('Preferred glossary terms:\n- appId')).toBe(true)
    },
  )

  it('retains the Chinese-to-English guidance for the en alias', () => {
    expect(buildRefineSystemPrompt({ translateOutput: true, targetLanguage: 'en' })).toContain(
      'When translating Chinese',
    )
  })
})

describe('selected-text translation language routing', () => {
  it.each(TARGET_LANGUAGES)('changes only the target language for $label', ({ value, label }) => {
    const template = buildTranslationSystemPrompt('english').split('English').join('{{language}}')

    expect(buildTranslationSystemPrompt(value).split(label).join('{{language}}')).toBe(template)
  })
})
