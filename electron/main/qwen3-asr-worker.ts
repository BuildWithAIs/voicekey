import { accessSync, constants } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { joinQwen3Segments, splitAudioForQwen3 } from './qwen3-asr-audio'

type Qwen3ASRWorkerData = {
  numThreads: number
  sherpaModulePath: string
  cpuConfig: string
  audioConfig: {
    sampleRate: number
  }
  model: {
    convFrontendFile: string
    encoderFile: string
    decoderFile: string
    tokenizerDir: string
    maxTotalLen: number
    maxNewTokens: number
    segmentMaxSeconds: number
  }
}

type Qwen3ASRRunResult = { stdout: string; stderr: string }
type WorkerCommand =
  | { id: number; command: 'verify'; modelDir: string }
  | { id: number; command: 'warm'; modelDir: string; hotwords: string }
  | {
      id: number
      command: 'transcribe'
      audioFilePath: string
      modelDir: string
      hotwords: string
    }
  | {
      id: number
      command: 'transcribePcm'
      sampleRate: number
      buffer: ArrayBuffer
      modelDir: string
      hotwords: string
    }

type OfflineStream = {
  acceptWaveform(waveform: { sampleRate: number; samples: Float32Array }): void
}

type OfflineRecognizer = {
  createStream(): OfflineStream
  decode(stream: OfflineStream): void
  getResult(stream: OfflineStream): { text?: string }
}

type SherpaNodeModule = {
  OfflineRecognizer: new (config: unknown) => OfflineRecognizer
  readWave(
    audioFilePath: string,
    enableExternalBuffer?: boolean,
  ): { samples: Float32Array; sampleRate: number }
}

if (!parentPort) {
  throw new Error('Qwen3 ASR worker requires parentPort')
}

const port = parentPort
const nodeRequire = createRequire(import.meta.url)
const data = workerData as Qwen3ASRWorkerData
const sherpa = nodeRequire(data.sherpaModulePath) as SherpaNodeModule

let cachedRecognizer: OfflineRecognizer | null = null
let cachedRecognizerModelDir: string | null = null
let cachedHotwords = ''

function createRecognizer(modelDir: string, hotwords = ''): OfflineRecognizer {
  // sherpa opens this file natively; fail here instead of exiting on a missing config.
  accessSync(data.cpuConfig, constants.R_OK)
  return new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: data.audioConfig.sampleRate, featureDim: 80 },
    modelConfig: {
      qwen3Asr: {
        convFrontend: path.join(modelDir, data.model.convFrontendFile),
        encoder: path.join(modelDir, data.model.encoderFile),
        decoder: path.join(modelDir, data.model.decoderFile),
        tokenizer: path.join(modelDir, data.model.tokenizerDir),
        maxTotalLen: data.model.maxTotalLen,
        maxNewTokens: data.model.maxNewTokens,
        temperature: 1e-6,
        topP: 0.8,
        seed: 42,
        hotwords,
      },
      numThreads: data.numThreads,
      provider: `cpu:${data.cpuConfig}`,
      debug: 0,
    },
  })
}

function getCachedRecognizer(modelDir: string, hotwords: string): OfflineRecognizer {
  if (!cachedRecognizer || cachedRecognizerModelDir !== modelDir || cachedHotwords !== hotwords) {
    cachedRecognizer = createRecognizer(modelDir, hotwords)
    cachedRecognizerModelDir = modelDir
    cachedHotwords = hotwords
  }
  return cachedRecognizer
}

function verifyModel(modelDir: string): void {
  createRecognizer(modelDir, '')
}

function transcribeSamples(
  samples: Float32Array,
  sampleRate: number,
  modelDir: string,
  hotwords: string,
): Qwen3ASRRunResult {
  if (!(samples instanceof Float32Array) || samples.length === 0) {
    return { stdout: '', stderr: 'Qwen3 ASR input audio contains no samples' }
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error(`Qwen3 ASR received invalid sample rate: ${sampleRate}`)
  }

  const recognizer = getCachedRecognizer(modelDir, hotwords)
  const segments = splitAudioForQwen3(samples, sampleRate, {
    maxSegmentSeconds: data.model.segmentMaxSeconds,
  })
  const outputs: string[] = []

  for (const segment of segments) {
    const stream = recognizer.createStream()
    stream.acceptWaveform({ sampleRate, samples: segment })
    recognizer.decode(stream)
    const result = recognizer.getResult(stream)
    if (result.text) outputs.push(result.text)
  }

  return { stdout: joinQwen3Segments(outputs), stderr: '' }
}

function transcribeFile(
  audioFilePath: string,
  modelDir: string,
  hotwords: string,
): Qwen3ASRRunResult {
  // Electron's V8 sandbox forbids N-API external ArrayBuffers; copy into a V8-owned Float32Array.
  const wave = sherpa.readWave(audioFilePath, false)
  return transcribeSamples(wave.samples, wave.sampleRate, modelDir, hotwords)
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Qwen3 ASR worker failed'
}

port.on('message', (message: WorkerCommand) => {
  try {
    if (message.command === 'verify') {
      verifyModel(message.modelDir)
      port.postMessage({ id: message.id, ok: true })
      return
    }

    if (message.command === 'warm') {
      getCachedRecognizer(message.modelDir, message.hotwords)
      port.postMessage({ id: message.id, ok: true })
      return
    }

    if (message.command === 'transcribe') {
      const result = transcribeFile(message.audioFilePath, message.modelDir, message.hotwords)
      port.postMessage({ id: message.id, ok: true, result })
      return
    }

    if (message.command === 'transcribePcm') {
      const samples = new Float32Array(message.buffer)
      const result = transcribeSamples(
        samples,
        message.sampleRate,
        message.modelDir,
        message.hotwords,
      )
      port.postMessage({ id: message.id, ok: true, result })
      return
    }

    throw new Error(
      `Unknown Qwen3 ASR worker command: ${(message as { command?: string }).command}`,
    )
  } catch (error) {
    port.postMessage({
      id: message.id,
      ok: false,
      error: getErrorMessage(error),
    })
  }
})
