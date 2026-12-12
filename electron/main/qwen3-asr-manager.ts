import { app } from 'electron'
import { totalmem } from 'node:os'
import path from 'node:path'
import { AUDIO_CONFIG, QWEN3_ASR, RECORDING } from '../shared/constants'
import type { LocalASRDownloadProgress, LocalASRStatus } from '../shared/types'
import { createASRRuntimeController } from './asr-runtime-controller'
import { configManager } from './config-manager'
import { withQwen3DecodeBudget } from './asr-runtime-policy'
import { formatQwen3Hotwords, getQwen3DecodeLimits } from './qwen3-asr-audio'

type Qwen3ASRRunResult = { stdout: string; stderr: string }

const limits = getQwen3DecodeLimits(totalmem())

function getHotwords(): string {
  return formatQwen3Hotwords(configManager.getUserDictionary(), limits.maxHotwordBytes)
}

let recognitionQueue: Promise<void> = Promise.resolve()

const runtime = createASRRuntimeController({
  label: 'Qwen3 ASR',
  installDirName: 'qwen3-asr',
  devEnvVar: 'VOICEKEY_QWEN3_ASR_MODEL_DIR',
  modelName: QWEN3_ASR.MODEL_NAME,
  modelVersion: QWEN3_ASR.MODEL_VERSION,
  healthCheckVersion: QWEN3_ASR.HEALTH_CHECK_VERSION,
  primaryFile: QWEN3_ASR.DECODER_FILE,
  files: QWEN3_ASR.MODEL_FILES,
  downloadSizeBytes: QWEN3_ASR.DOWNLOAD_SIZE_BYTES,
  orderUrlsByRegion: true,
  workerFileName: 'qwen3-asr-worker.mjs',
  createWorkerData: (numThreads, sherpaModulePath) => ({
    numThreads,
    sherpaModulePath,
    audioConfig: { sampleRate: AUDIO_CONFIG.SAMPLE_RATE },
    cpuConfig: app.isPackaged
      ? path.join(process.resourcesPath, 'qwen3-cpu.conf')
      : path.join(app.getAppPath(), 'electron', 'main', 'qwen3-cpu.conf'),
    model: {
      convFrontendFile: QWEN3_ASR.CONV_FRONTEND_FILE,
      encoderFile: QWEN3_ASR.ENCODER_FILE,
      decoderFile: QWEN3_ASR.DECODER_FILE,
      tokenizerDir: QWEN3_ASR.TOKENIZER_DIR,
      maxTotalLen: limits.maxTotalLen,
      maxNewTokens: QWEN3_ASR.MAX_NEW_TOKENS,
      segmentMaxSeconds: limits.maxSegmentSeconds,
    },
  }),
  releaseBeforeDelete: releaseQwen3ASR,
})

export const getQwen3ASRStatus = (): LocalASRStatus => runtime.getStatus()

function enqueueRecognition(
  execute: (modelDir: string, hotwords: string) => Promise<Qwen3ASRRunResult>,
): Promise<Qwen3ASRRunResult> {
  if (runtime.isDeleting()) {
    return Promise.reject(new Error('Qwen3 ASR model deletion is in progress'))
  }

  runtime.clearIdleTimer()
  const generation = runtime.getGeneration()

  const run = async (): Promise<Qwen3ASRRunResult> => {
    runtime.clearIdleTimer()
    try {
      if (runtime.isCancelled(generation)) throw new Error('Recognition cancelled')
      if (runtime.isTerminating()) await runtime.awaitTerminating()
      if (runtime.needsThreadReset()) await runtime.terminate()
      const modelDir = runtime.requireReadyModelDir()
      const hotwords = getHotwords()
      return await withQwen3DecodeBudget(() => execute(modelDir, hotwords))
    } finally {
      runtime.scheduleIdleTermination()
    }
  }

  const nextRun = recognitionQueue.then(run, run)
  recognitionQueue = nextRun.then(
    () => undefined,
    () => undefined,
  )
  return nextRun
}

export function runQwen3ASR(audioFilePath: string): Promise<Qwen3ASRRunResult> {
  return enqueueRecognition((modelDir, hotwords) =>
    runtime.call<Qwen3ASRRunResult>(
      { command: 'transcribe', audioFilePath, modelDir, hotwords },
      RECORDING.TRANSCRIPTION_TIMEOUT_MS,
    ),
  )
}

export function runQwen3ASRPcm(
  sampleRate: number,
  samples: Float32Array,
): Promise<Qwen3ASRRunResult> {
  const copy = new Float32Array(samples.length)
  copy.set(samples)
  const buffer = copy.buffer
  return enqueueRecognition((modelDir, hotwords) =>
    runtime.call<Qwen3ASRRunResult>(
      { command: 'transcribePcm', sampleRate, buffer, modelDir, hotwords },
      RECORDING.TRANSCRIPTION_TIMEOUT_MS,
      [buffer],
    ),
  )
}

export async function warmQwen3ASR(): Promise<void> {
  if (runtime.isDeleting()) {
    throw new Error('Qwen3 ASR model deletion is in progress')
  }
  runtime.clearIdleTimer()
  if (runtime.needsThreadReset()) await runtime.terminate()
  const modelDir = runtime.requireReadyModelDir()
  const hotwords = getHotwords()
  try {
    await runtime.call<void>({ command: 'warm', modelDir, hotwords })
  } finally {
    runtime.scheduleIdleTermination()
  }
}

export const cancelQwen3ASR = (): Promise<void> => runtime.terminate()

export async function releaseQwen3ASR(): Promise<void> {
  await recognitionQueue
  await runtime.terminate()
}

export const deleteQwen3ASRAssets = (): Promise<LocalASRStatus> => runtime.deleteAssets()
export const cancelQwen3ASRDownload = (): Promise<void> => runtime.cancelDownload()
export const downloadQwen3ASRAssets = (
  onProgress?: (progress: LocalASRDownloadProgress) => void,
): Promise<LocalASRStatus> => runtime.download(onProgress)
