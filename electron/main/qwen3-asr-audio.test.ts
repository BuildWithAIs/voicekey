import { describe, expect, it } from 'vitest'
import { formatQwen3Hotwords, joinQwen3Segments, splitAudioForQwen3 } from './qwen3-asr-audio'

describe('Qwen3 ASR audio and hotword helpers', () => {
  it('formats unique hotwords while stripping commas and newlines', () => {
    expect(
      formatQwen3Hotwords([
        '  SenseVoice ',
        'Qwen3, ASR',
        'SenseVoice',
        'Apple\nSilicon',
        '   ',
        'React，组件',
      ]),
    ).toBe('SenseVoice,Qwen3 ASR,Apple Silicon,React 组件')
  })

  it('keeps short audio as a single segment without splitting', () => {
    const samples = new Float32Array(16_000 * 10)
    const segments = splitAudioForQwen3(samples, 16_000)

    expect(segments).toHaveLength(1)
    expect(segments[0]).toBe(samples)
  })

  it('splits long audio near the quietest pause inside the search window', () => {
    const sampleRate = 1_000
    const samples = new Float32Array(sampleRate * 40).fill(0.5)
    // Put a clear 1-second silence pause centered at 21.5s (inside 18s-25s window).
    for (let i = 21_000; i < 22_000; i += 1) {
      samples[i] = 0
    }

    const segments = splitAudioForQwen3(samples, sampleRate, {
      minSegmentSeconds: 18,
      maxSegmentSeconds: 25,
    })

    expect(segments).toHaveLength(2)
    expect(segments[0].length).toBeGreaterThanOrEqual(21_000)
    expect(segments[0].length).toBeLessThanOrEqual(22_000)
    expect(segments[0].length + segments[1].length).toBe(samples.length)
  })

  it('joins Chinese segments directly and separates adjacent ASCII words with a space', () => {
    expect(joinQwen3Segments(['你好，', '世界。'])).toBe('你好，世界。')
    expect(joinQwen3Segments(['Hello world.', 'This is Voice Key.'])).toBe(
      'Hello world. This is Voice Key.',
    )
    expect(joinQwen3Segments(['  ', 'React', '组件'])).toBe('React组件')
  })
})
