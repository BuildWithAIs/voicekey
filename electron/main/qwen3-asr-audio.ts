import { QWEN3_ASR } from '../shared/constants'

const MAX_HOTWORDS_CHARS = 2_000
const ENERGY_WINDOW_SECONDS = 0.05
const ENERGY_STEP_SECONDS = 0.025

export type Qwen3SegmentOptions = {
  minSegmentSeconds?: number
  maxSegmentSeconds?: number
}

export function formatQwen3Hotwords(terms: readonly string[]): string {
  const unique: string[] = []
  const seen = new Set<string>()
  let totalChars = 0

  for (const raw of terms) {
    const cleaned = raw
      .replace(/[\r\n,，]+/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim()
    if (!cleaned || seen.has(cleaned)) continue
    const nextLength = totalChars + (unique.length > 0 ? 1 : 0) + cleaned.length
    if (nextLength > MAX_HOTWORDS_CHARS) break
    seen.add(cleaned)
    unique.push(cleaned)
    totalChars = nextLength
  }

  return unique.join(',')
}

export function splitAudioForQwen3(
  samples: Float32Array,
  sampleRate: number,
  options: Qwen3SegmentOptions = {},
): Float32Array[] {
  if (samples.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return []
  }

  const maxSeconds = options.maxSegmentSeconds ?? QWEN3_ASR.SEGMENT_MAX_SECONDS
  const minSeconds = Math.min(
    options.minSegmentSeconds ?? QWEN3_ASR.SEGMENT_MIN_SECONDS,
    maxSeconds,
  )
  const maxSamples = Math.max(1, Math.round(maxSeconds * sampleRate))
  const minSamples = Math.max(1, Math.round(minSeconds * sampleRate))

  if (samples.length <= maxSamples) {
    return [samples]
  }

  const windowSamples = Math.max(1, Math.round(ENERGY_WINDOW_SECONDS * sampleRate))
  const stepSamples = Math.max(1, Math.round(ENERGY_STEP_SECONDS * sampleRate))
  const segments: Float32Array[] = []

  let offset = 0
  while (samples.length - offset > maxSamples) {
    const searchStart = offset + minSamples
    const searchEnd = offset + maxSamples
    const splitAt = findLowestEnergyPoint(
      samples,
      searchStart,
      searchEnd,
      windowSamples,
      stepSamples,
    )
    segments.push(samples.subarray(offset, splitAt))
    offset = splitAt
  }

  if (offset < samples.length) {
    segments.push(samples.subarray(offset))
  }

  return segments
}

function findLowestEnergyPoint(
  samples: Float32Array,
  start: number,
  end: number,
  windowSamples: number,
  stepSamples: number,
): number {
  const halfWindow = Math.floor(windowSamples / 2)
  let bestIndex = end
  let bestEnergy = Number.POSITIVE_INFINITY

  for (let pos = start; pos <= end; pos += stepSamples) {
    const from = Math.max(start, pos - halfWindow)
    const to = Math.min(samples.length, pos + halfWindow)
    if (to <= from) continue

    let sumSquares = 0
    for (let i = from; i < to; i += 1) {
      const value = samples[i]
      sumSquares += value * value
    }
    const meanSquare = sumSquares / (to - from)
    if (meanSquare < bestEnergy) {
      bestEnergy = meanSquare
      bestIndex = pos
    }
  }

  return bestIndex
}

export function joinQwen3Segments(segments: readonly string[]): string {
  let combined = ''
  for (const raw of segments) {
    const part = raw.trim()
    if (!part) continue
    if (!combined) {
      combined = part
      continue
    }
    const prevChar = combined[combined.length - 1]
    const nextChar = part[0]
    const needsSpace = /[A-Za-z0-9.,!?;:]$/u.test(prevChar) && /^[A-Za-z0-9]/u.test(nextChar)
    combined += needsSpace ? ` ${part}` : part
  }
  return combined
}
