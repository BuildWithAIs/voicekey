import { AUDIO_CONFIG, RECORDING, STREAMING_ASR } from '../shared/constants'
import type {
  LocalASRDownloadProgress,
  LocalASRStatus,
  StreamingAudioFramePayload,
} from '../shared/types'
import { createASRRuntimeController } from './asr-runtime-controller'
import { configManager } from './config-manager'
import { t } from './i18n'
import { cancelQwen3ASR, getQwen3ASRStatus, runQwen3ASRPcm } from './qwen3-asr-manager'

type StreamingASRFinalResult = { text: string }
type StreamingWorkerEvent =
  | { event: 'consumed'; sessionId: string; sequence: number }
  | { event: 'partial'; sessionId: string; text: string }
  | { event: 'session-error'; sessionId: string; error: string }

type StreamingSessionCallbacks = {
  onPartial: (text: string) => void
  onError: (error: Error) => void
}

type ActiveStreamingSession = {
  id: string
  ready: Promise<void>
  frameQueue: Promise<void>
  lastSequence: number
  pendingFrames: Map<number, number>
  pendingSeconds: number
  backlogLimitSeconds: number
  catchupDeadline: number | null
  failure: Error | null
  errorReported: boolean
  callbacks: StreamingSessionCallbacks
  capturePcmForSecondPass: boolean
  capturedSampleRate: number | null
  capturedChunks: Float32Array[]
  capturedSampleCount: number
  runningSecondPass: boolean
}

let activeSession: ActiveStreamingSession | null = null

function reportSessionError(session: ActiveStreamingSession, error: Error): void {
  if (!session.failure) session.failure = error
  if (session.errorReported) return
  session.errorReported = true
  session.callbacks.onError(error)
}

const runtime = createASRRuntimeController({
  label: 'Streaming ASR',
  installDirName: 'x-asr-480ms',
  devEnvVar: 'VOICEKEY_STREAMING_ASR_MODEL_DIR',
  modelName: STREAMING_ASR.MODEL_NAME,
  modelVersion: STREAMING_ASR.MODEL_VERSION,
  healthCheckVersion: STREAMING_ASR.HEALTH_CHECK_VERSION,
  primaryFile: STREAMING_ASR.ENCODER_FILE,
  files: STREAMING_ASR.MODEL_FILES,
  downloadSizeBytes: STREAMING_ASR.DOWNLOAD_SIZE_BYTES,
  missingPrefix: 'asr/',
  orderUrlsByRegion: true,
  workerFileName: 'streaming-asr-worker.mjs',
  createWorkerData: (numThreads, sherpaModulePath) => ({
    numThreads,
    sherpaModulePath,
    audioConfig: { sampleRate: AUDIO_CONFIG.SAMPLE_RATE },
    model: {
      encoderFile: STREAMING_ASR.ENCODER_FILE,
      decoderFile: STREAMING_ASR.DECODER_FILE,
      joinerFile: STREAMING_ASR.JOINER_FILE,
      tokensFile: STREAMING_ASR.TOKENS_FILE,
      modelType: STREAMING_ASR.MODEL_TYPE,
      finalTailPaddingMs: STREAMING_ASR.FINAL_TAIL_PADDING_MS,
      endpointRules: STREAMING_ASR.ENDPOINT_RULES,
    },
  }),
  onWorkerEvent: (raw) => {
    const message = raw as StreamingWorkerEvent
    const session = activeSession
    if (!session || session.id !== message.sessionId) return
    if (message.event === 'consumed') {
      session.pendingSeconds = Math.max(
        0,
        session.pendingSeconds - (session.pendingFrames.get(message.sequence) ?? 0),
      )
      session.pendingFrames.delete(message.sequence)
    } else if (message.event === 'partial') {
      session.callbacks.onPartial(message.text)
    } else {
      reportSessionError(session, new Error(message.error))
    }
  },
  onWorkerFailure: (error) => {
    if (activeSession) reportSessionError(activeSession, error)
  },
  isIdleBlocked: () => Boolean(activeSession),
  onBeforeTerminate: () => {
    activeSession = null
  },
  releaseBeforeDelete: releaseStreamingASR,
})

export const getStreamingASRStatus = (): LocalASRStatus => runtime.getStatus()
export const isStreamingTwoPassReady = (): boolean => getQwen3ASRStatus().ready

export async function startStreamingASRSession(
  sessionId: string,
  callbacks: StreamingSessionCallbacks,
): Promise<void> {
  if (runtime.isDeleting()) {
    throw new Error('Streaming ASR model deletion is in progress')
  }

  runtime.clearIdleTimer()
  if (activeSession && activeSession.id !== sessionId) {
    await cancelStreamingASRSession(activeSession.id)
  }

  if (runtime.needsThreadReset()) await runtime.terminate()
  const modelDir = runtime.requireReadyModelDir()

  const session: ActiveStreamingSession = {
    id: sessionId,
    ready: Promise.resolve(),
    frameQueue: Promise.resolve(),
    lastSequence: -1,
    pendingFrames: new Map(),
    pendingSeconds: 0,
    backlogLimitSeconds: RECORDING.MAX_STREAMING_STARTUP_SECONDS,
    catchupDeadline: null,
    failure: null,
    errorReported: false,
    callbacks,
    capturePcmForSecondPass: isStreamingTwoPassReady(),
    capturedSampleRate: null,
    capturedChunks: [],
    capturedSampleCount: 0,
    runningSecondPass: false,
  }
  activeSession = session

  session.ready = runtime
    .call<void>({
      command: 'start',
      terms: configManager.getUserDictionary(),
      sessionId,
      modelDir,
    })
    .catch((error: unknown) => {
      const normalized = error instanceof Error ? error : new Error(String(error))
      reportSessionError(session, normalized)
      throw normalized
    })

  await session.ready
  // Loading is slower than steady-state inference. Permit a bounded capture
  // buffer during cold start, then require the recognizer to catch up promptly.
  session.backlogLimitSeconds = Math.max(
    RECORDING.MAX_STREAMING_BACKLOG_SECONDS,
    session.pendingSeconds + 0.5,
  )
  session.catchupDeadline = Date.now() + RECORDING.STREAMING_CATCHUP_TIMEOUT_MS
}

export async function warmStreamingASR(): Promise<void> {
  // A warm request must not replace an active session's dictionary/recognizer.
  if (activeSession) return
  if (runtime.isDeleting()) {
    throw new Error('Streaming ASR model deletion is in progress')
  }

  runtime.clearIdleTimer()
  if (runtime.needsThreadReset()) await runtime.terminate()
  const modelDir = runtime.requireReadyModelDir()

  try {
    await runtime.call<void>({
      command: 'warm',
      modelDir,
      terms: configManager.getUserDictionary(),
    })
  } finally {
    runtime.scheduleIdleTermination()
  }
}

export function pushStreamingAudioFrame(payload: StreamingAudioFramePayload): void {
  const session = activeSession
  if (!session || session.id !== payload.sessionId || session.failure) return
  if (payload.sequence !== session.lastSequence + 1) {
    reportSessionError(session, new Error(t('errors.audioSequence')))
    return
  }

  const seconds = payload.buffer.byteLength / Float32Array.BYTES_PER_ELEMENT / payload.sampleRate
  if (
    session.catchupDeadline !== null &&
    session.pendingSeconds <= RECORDING.MAX_STREAMING_BACKLOG_SECONDS
  ) {
    session.backlogLimitSeconds = RECORDING.MAX_STREAMING_BACKLOG_SECONDS
    session.catchupDeadline = null
  }
  if (
    session.pendingSeconds + seconds > session.backlogLimitSeconds ||
    (session.catchupDeadline !== null && Date.now() > session.catchupDeadline)
  ) {
    reportSessionError(session, new Error(t('errors.asrOverloaded')))
    return
  }

  session.pendingSeconds += seconds
  session.pendingFrames.set(payload.sequence, seconds)
  session.lastSequence = payload.sequence

  const { buffer } = payload
  if (session.capturePcmForSecondPass) {
    if (session.capturedSampleRate === null) {
      session.capturedSampleRate = payload.sampleRate
    }
    if (session.capturedSampleRate === payload.sampleRate) {
      const copy = new Float32Array(new Float32Array(buffer))
      session.capturedChunks.push(copy)
      session.capturedSampleCount += copy.length
    } else {
      session.capturePcmForSecondPass = false
      session.capturedChunks = []
      session.capturedSampleCount = 0
    }
  }
  session.frameQueue = session.frameQueue
    .then(() => session.ready)
    .then(() => {
      if (activeSession !== session || session.failure) return
      runtime.getWorker().postMessage(
        {
          command: 'audio',
          sessionId: payload.sessionId,
          sequence: payload.sequence,
          sampleRate: payload.sampleRate,
          buffer,
        },
        [buffer],
      )
    })
    .catch((error: unknown) => {
      reportSessionError(
        session,
        error instanceof Error ? error : new Error('Failed to stream audio to ASR worker'),
      )
    })
}

export async function finishStreamingASRSession(
  sessionId: string,
  finalSequence?: number,
): Promise<string> {
  const session = activeSession
  if (!session || session.id !== sessionId) {
    throw new Error('Streaming ASR session is not active')
  }

  try {
    if (finalSequence !== undefined && finalSequence !== session.lastSequence + 1) {
      throw new Error(t('errors.audioSequence'))
    }
    await session.ready
    await session.frameQueue
    if (session.failure) throw session.failure

    const result = await runtime.call<StreamingASRFinalResult>({ command: 'finish', sessionId })
    let finalText = result.text
    session.callbacks.onPartial(finalText)

    const shouldRunSecondPass =
      session.capturePcmForSecondPass &&
      session.capturedSampleRate !== null &&
      session.capturedSampleCount > 0 &&
      isStreamingTwoPassReady()

    if (shouldRunSecondPass && session.capturedSampleRate !== null) {
      const merged = mergePcmChunks(session.capturedChunks, session.capturedSampleCount)
      const sampleRate = session.capturedSampleRate
      session.capturedChunks = []
      session.capturedSampleCount = 0
      session.runningSecondPass = true
      try {
        const secondPass = await runQwen3ASRPcm(sampleRate, merged)
        if (activeSession !== session) {
          throw new Error('Streaming ASR session was cancelled')
        }
        const refined = secondPass.stdout
          .replace(/<\|[^|]+?\|>/gu, '')
          .replace(/\r\n/g, '\n')
          .trim()
        if (refined.length > 0) {
          finalText = refined
          session.callbacks.onPartial(finalText)
        }
      } catch (error) {
        if (activeSession !== session) throw error
        console.warn(
          '[ASR:Streaming] Two-pass Qwen3 refinement failed, keeping streaming draft:',
          error instanceof Error ? error.message : 'unknown',
        )
      } finally {
        session.runningSecondPass = false
      }
    }

    return finalText
  } catch (error) {
    await runtime.terminate()
    throw error
  } finally {
    session.capturedChunks = []
    session.capturedSampleCount = 0
    if (activeSession === session) activeSession = null
    runtime.scheduleIdleTermination()
  }
}

function mergePcmChunks(chunks: readonly Float32Array[], totalSamples: number): Float32Array {
  const merged = new Float32Array(totalSamples)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  return merged
}

export async function cancelStreamingASRSession(sessionId: string): Promise<void> {
  if (!activeSession || activeSession.id !== sessionId) return
  // Termination bypasses queued PCM and synchronous inference. Never queue a
  // cancel command behind the work the user is trying to stop.
  const wasRunningSecondPass = activeSession.runningSecondPass
  activeSession.capturedChunks = []
  activeSession.capturedSampleCount = 0
  activeSession = null
  await Promise.all([
    runtime.terminate(),
    wasRunningSecondPass ? cancelQwen3ASR() : Promise.resolve(),
  ])
}

export async function releaseStreamingASR(): Promise<void> {
  if (activeSession) {
    throw new Error('Cannot release streaming ASR while a session is active')
  }
  await runtime.terminate()
}

export const deleteStreamingASRAssets = (): Promise<LocalASRStatus> => runtime.deleteAssets()
export const cancelStreamingASRDownload = (): Promise<void> => runtime.cancelDownload()
export const downloadStreamingASRAssets = (
  onProgress?: (progress: LocalASRDownloadProgress) => void,
): Promise<LocalASRStatus> => runtime.download(onProgress)
