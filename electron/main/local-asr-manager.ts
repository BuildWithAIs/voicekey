import { AUDIO_CONFIG, LOCAL_ASR, RECORDING } from '../shared/constants'
import type { LocalASRDownloadProgress, LocalASRStatus } from '../shared/types'
import { createASRRuntimeController } from './asr-runtime-controller'

type LocalASRRunResult = { stdout: string; stderr: string }

let recognitionQueue: Promise<void> = Promise.resolve()

const runtime = createASRRuntimeController({
  label: 'Local ASR',
  installDirName: 'sensevoice',
  devEnvVar: 'VOICEKEY_ASR_MODEL_DIR',
  modelName: LOCAL_ASR.MODEL_NAME,
  modelVersion: LOCAL_ASR.MODEL_VERSION,
  healthCheckVersion: LOCAL_ASR.HEALTH_CHECK_VERSION,
  primaryFile: LOCAL_ASR.MODEL_FILE,
  files: LOCAL_ASR.MODEL_FILES,
  downloadSizeBytes: LOCAL_ASR.DOWNLOAD_SIZE_BYTES,
  workerFileName: 'local-asr-worker.mjs',
  createWorkerData: (numThreads, sherpaModulePath) => ({
    numThreads,
    sherpaModulePath,
    audioConfig: { sampleRate: AUDIO_CONFIG.SAMPLE_RATE },
    localASR: {
      modelFile: LOCAL_ASR.MODEL_FILE,
      tokensFile: LOCAL_ASR.TOKENS_FILE,
      language: LOCAL_ASR.LANGUAGE,
    },
  }),
  releaseBeforeDelete: releaseLocalASR,
})

export const getLocalASRStatus = (): LocalASRStatus => runtime.getStatus()

export async function runLocalASR(audioFilePath: string): Promise<LocalASRRunResult> {
  if (runtime.isDeleting()) {
    throw new Error('Local ASR model deletion is in progress')
  }

  // Count a queued request as activity immediately, even if another job is ahead in the queue.
  runtime.clearIdleTimer()
  const generation = runtime.getGeneration()

  const run = async (): Promise<LocalASRRunResult> => {
    runtime.clearIdleTimer()
    try {
      if (runtime.isCancelled(generation)) throw new Error('Recognition cancelled')
      if (runtime.isTerminating()) await runtime.awaitTerminating()
      if (runtime.needsThreadReset()) await runtime.terminate()
      const modelDir = runtime.requireReadyModelDir()
      return await runtime.call<LocalASRRunResult>(
        { command: 'transcribe', audioFilePath, modelDir },
        RECORDING.TRANSCRIPTION_TIMEOUT_MS,
      )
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

export const cancelLocalASR = (): Promise<void> => runtime.terminate()

export async function releaseLocalASR(): Promise<void> {
  await recognitionQueue
  await runtime.terminate()
}

export const deleteLocalASRAssets = (): Promise<LocalASRStatus> => runtime.deleteAssets()
export const cancelLocalASRDownload = (): Promise<void> => runtime.cancelDownload()
export const downloadLocalASRAssets = (
  onProgress?: (progress: LocalASRDownloadProgress) => void,
): Promise<LocalASRStatus> => runtime.download(onProgress)
