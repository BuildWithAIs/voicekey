import { describe, expect, it } from 'vitest'
import {
  formatQwen3Hotwords,
  getQwen3DecodeLimits,
  joinQwen3Segments,
  splitAudioForQwen3,
} from './qwen3-asr-audio'

describe('Qwen3 ASR audio and hotword helpers', () => {
  it('formats unique hotwords while stripping commas and newlines', () => {
    expect(
      formatQwen3Hotwords(
        ['  SenseVoice ', 'Qwen3, ASR', 'SenseVoice', 'Apple\nSilicon', '   ', 'React，组件'],
        128,
      ),
    ).toBe('SenseVoice,Qwen3 ASR,Apple Silicon,React 组件')
  })

  it('counts UTF-8 bytes and skips oversized terms without truncating them', () => {
    expect(formatQwen3Hotwords(['中文', '过长词条', 'API', '再'], 10)).toBe('中文,API')
  })

  it.each([
    [8, 20],
    [16, 30],
    [24, 60],
    [64, 60],
  ])(
    'fits a five-minute session into bounded decoder contexts on %i GiB machines',
    (gib, expectedSeconds) => {
      const limits = getQwen3DecodeLimits(gib * 1024 ** 3)
      expect(limits.maxSegmentSeconds).toBe(expectedSeconds)
      expect(limits.maxHotwordBytes).toBeGreaterThan(0)
      expect(expectedSeconds * 13 + 32 + limits.maxHotwordBytes + 512).toBeLessThanOrEqual(
        limits.maxTotalLen,
      )
      const samples = new Float32Array(300_000)
      const segments = splitAudioForQwen3(samples, 1_000, limits)
      let offset = 0
      for (const segment of segments) {
        expect(segment.buffer).toBe(samples.buffer)
        expect(segment.byteOffset).toBe(offset)
        expect(segment.length).toBeLessThanOrEqual(expectedSeconds * 1_000)
        expect(segment.length).toBeGreaterThanOrEqual(5_000)
        offset += segment.byteLength
      }
      expect(offset).toBe(samples.byteLength)
    },
  )

  it.each([10, 26.727, 45, 60])('decodes %s seconds in one pass on a 24 GiB machine', (seconds) => {
    const samples = new Float32Array(Math.round(16_000 * seconds))
    const segments = splitAudioForQwen3(samples, 16_000, getQwen3DecodeLimits(24 * 1024 ** 3))
    expect(segments).toHaveLength(1)
    expect(segments[0]).toBe(samples)
  })

  it('leaves context for the last phrase instead of splitting at a quieter late pause', () => {
    const samples = new Float32Array(61_727).fill(0.5)
    samples.fill(0.02, 54_600, 54_900)
    samples.fill(0, 59_000, 59_350)

    const segments = splitAudioForQwen3(samples, 1_000)

    expect(segments).toHaveLength(2)
    expect(segments[0].length).toBeGreaterThanOrEqual(54_600)
    expect(segments[0].length).toBeLessThan(54_900)
    expect(segments[1].length).toBeGreaterThanOrEqual(5_000)
  })

  it('preserves earlier pauses and reserves the tail across multiple cuts', () => {
    const samples = new Float32Array(121_000).fill(0.4)
    samples.fill(0, 59_000, 59_200)
    samples.fill(0.01, 114_000, 114_200)
    samples.fill(0, 118_000, 118_200)

    const segments = splitAudioForQwen3(samples, 1_000)

    expect(segments).toHaveLength(3)
    expect(segments[0].length).toBeGreaterThanOrEqual(59_000)
    expect(segments[0].length).toBeLessThan(59_200)
    expect(segments[2].length).toBeGreaterThanOrEqual(6_800)
    expect(segments[2].length).toBeLessThanOrEqual(7_000)
  })

  it('honors fixed custom bounds', () => {
    const segments = splitAudioForQwen3(new Float32Array(25_000), 1_000, {
      minSegmentSeconds: 10,
      maxSegmentSeconds: 10,
    })
    expect(segments.map((segment) => segment.length)).toEqual([10_000, 10_000, 5_000])
  })

  it('joins Chinese segments directly and separates adjacent ASCII words with a space', () => {
    expect(joinQwen3Segments(['你好，', '世界。'])).toBe('你好，世界。')
    expect(joinQwen3Segments(['Hello world.', 'This is Voice Key.'])).toBe(
      'Hello world. This is Voice Key.',
    )
    expect(joinQwen3Segments(['  ', 'React', '组件'])).toBe('React组件')
  })
})
