import { QWEN3_ASR } from '../shared/constants'

// Qwen3 consumes up to 13 audio tokens per second. Bound hotwords by UTF-8
// bytes (a conservative token upper bound), leaving room for prompt and output.
const AUDIO_TOKENS_PER_SECOND = 13
const PROMPT_RESERVE = 32
// Each clip is decoded independently. A one-word tail loses context and often starts a false sentence.
const MIN_TAIL_SECONDS = 5
const ENERGY_WINDOW_SECONDS = 0.05
const ENERGY_STEP_SECONDS = 0.025

export type Qwen3SegmentOptions = {
  minSegmentSeconds?: number
  maxSegmentSeconds?: number
}

export function getQwen3DecodeLimits(memoryBytes: number) {
  // Longer prefill tensors share the process with Electron and possibly X-ASR.
  const gib = memoryBytes / 1024 ** 3
  const maxSegmentSeconds = gib >= 24 ? QWEN3_ASR.SEGMENT_MAX_SECONDS : gib >= 16 ? 30 : 20
  const maxTotalLen = gib >= 24 ? 1536 : 1024
  const maxHotwordBytes =
    maxTotalLen -
    maxSegmentSeconds * AUDIO_TOKENS_PER_SECOND -
    PROMPT_RESERVE -
    QWEN3_ASR.MAX_NEW_TOKENS
  return { maxSegmentSeconds, maxTotalLen, maxHotwordBytes }
}

export function formatQwen3Hotwords(terms: readonly string[], maxBytes: number): string {
  const unique: string[] = []
  const seen = new Set<string>()
  let totalBytes = 0

  for (const raw of terms) {
    const cleaned = raw
      .replace(/[\r\n,，]+/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim()
    if (!cleaned || seen.has(cleaned)) continue
    const nextLength = totalBytes + (unique.length > 0 ? 1 : 0) + Buffer.byteLength(cleaned)
    if (nextLength > maxBytes) continue
    seen.add(cleaned)
    unique.push(cleaned)
    totalBytes = nextLength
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
  const minSeconds = Math.min(options.minSegmentSeconds ?? maxSeconds * 0.75, maxSeconds)
  const maxSamples = Math.max(1, Math.round(maxSeconds * sampleRate))
  const minSamples = Math.max(1, Math.round(minSeconds * sampleRate))

  if (samples.length <= maxSamples) {
    return [samples]
  }

  const windowSamples = Math.max(1, Math.round(ENERGY_WINDOW_SECONDS * sampleRate))
  const stepSamples = Math.max(1, Math.round(ENERGY_STEP_SECONDS * sampleRate))
  // Respect custom segment bounds even when the search window is narrower than the tail target.
  const tailSamples = Math.min(maxSamples - minSamples, Math.round(MIN_TAIL_SECONDS * sampleRate))
  const segments: Float32Array[] = []

  let offset = 0
  while (samples.length - offset > maxSamples) {
    const searchStart = offset + minSamples
    const searchEnd = Math.min(offset + maxSamples, samples.length - tailSamples)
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
