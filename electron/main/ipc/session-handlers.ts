import { ipcMain } from 'electron'
import { RECORDING } from '../../shared/constants'
import { isRecord } from '../../shared/llm-config'
import {
  IPC_CHANNELS,
  type AudioChunkPayload,
  type RecordingStopRequest,
  type StreamingAudioEndPayload,
  type StreamingAudioFramePayload,
  type VoiceSession,
} from '../../shared/types'
import { recordingStopped } from '../audio/session-manager'
import { t } from '../i18n'
import { showNotification } from '../notification'
import { handleOverlayCancel } from '../window/overlay'
import { isFromBackgroundWindow } from './guards'

// Classic capture submits a single final file; sessions use opaque UUIDs.
const MAX_SESSION_ID_LENGTH = 128
const MAX_MIME_TYPE_LENGTH = 128
const SESSION_ID_PATTERN = /^[A-Za-z0-9._-]+$/
const MAX_STREAMING_FRAME_BYTES = 1024 * 1024
const MAX_AUDIO_SEQUENCE = 10_000_000

function hasValidSessionId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_SESSION_ID_LENGTH &&
    SESSION_ID_PATTERN.test(value)
  )
}

function isValidSequence(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_AUDIO_SEQUENCE
  )
}

function isValidAudioChunkPayload(payload: unknown): payload is AudioChunkPayload {
  if (!isRecord(payload)) return false
  const { sessionId, chunkIndex, isFinal, mimeType, buffer } = payload
  return (
    hasValidSessionId(sessionId) &&
    chunkIndex === 0 &&
    isFinal === true &&
    typeof mimeType === 'string' &&
    mimeType.length <= MAX_MIME_TYPE_LENGTH &&
    buffer instanceof ArrayBuffer &&
    buffer.byteLength <= RECORDING.MAX_AUDIO_BYTES
  )
}

function isValidStreamingAudioFramePayload(
  payload: unknown,
): payload is StreamingAudioFramePayload {
  if (!isRecord(payload)) return false
  const { sessionId, sequence, sampleRate, buffer } = payload
  return (
    hasValidSessionId(sessionId) &&
    isValidSequence(sequence) &&
    typeof sampleRate === 'number' &&
    Number.isFinite(sampleRate) &&
    sampleRate >= 8_000 &&
    sampleRate <= 192_000 &&
    buffer instanceof ArrayBuffer &&
    buffer.byteLength > 0 &&
    buffer.byteLength <= MAX_STREAMING_FRAME_BYTES &&
    buffer.byteLength % Float32Array.BYTES_PER_ELEMENT === 0
  )
}

function isValidStreamingAudioEndPayload(payload: unknown): payload is StreamingAudioEndPayload {
  return (
    isRecord(payload) && hasValidSessionId(payload.sessionId) && isValidSequence(payload.sequence)
  )
}

export type SessionHandlersDeps = {
  handleStopRecording: (source: RecordingStopRequest['reason']) => Promise<void>
  handleAudioChunk: (payload: AudioChunkPayload) => Promise<void>
  handleStreamingAudioFrame: (payload: StreamingAudioFramePayload) => void
  handleStreamingAudioEnd: (payload: StreamingAudioEndPayload) => Promise<void>
  handleCancelSession: () => Promise<void>
  getCurrentSession: () => VoiceSession | null
}

let deps: SessionHandlersDeps

export function initSessionHandlers(dependencies: SessionHandlersDeps): void {
  deps = dependencies
}

export function registerSessionHandlers(): void {
  ipcMain.on(IPC_CHANNELS.RECORDING_STOPPED, (event, sessionId: unknown) => {
    if (isFromBackgroundWindow(event) && hasValidSessionId(sessionId)) {
      recordingStopped(sessionId)
    }
  })

  ipcMain.on(IPC_CHANNELS.MICROPHONE_FALLBACK, (event, sessionId: unknown, label: unknown) => {
    if (!isFromBackgroundWindow(event) || sessionId !== deps.getCurrentSession()?.id) return
    showNotification(
      t('settings.microphone.label'),
      t('settings.microphone.fallbackNotice', {
        device: typeof label === 'string' ? label.slice(0, 200) : '',
      }),
    )
  })

  ipcMain.handle(IPC_CHANNELS.SESSION_STOP, async (event, payload: unknown) => {
    if (!isFromBackgroundWindow(event) || !isRecord(payload)) return
    const { sessionId, reason } = payload
    if (
      !hasValidSessionId(sessionId) ||
      sessionId !== deps.getCurrentSession()?.id ||
      (reason !== 'microphone-ended' && reason !== 'duration-limit')
    ) {
      return
    }
    await deps.handleStopRecording(reason)
  })

  ipcMain.handle(IPC_CHANNELS.SESSION_STATUS, () => deps.getCurrentSession()?.status || 'idle')

  ipcMain.on(IPC_CHANNELS.AUDIO_DATA, (event, payload: unknown) => {
    if (!isFromBackgroundWindow(event)) return
    if (!isValidAudioChunkPayload(payload)) {
      console.error('[IPC:Session] Dropping malformed AUDIO_DATA payload')
      return
    }
    if (deps.getCurrentSession()?.asrMode === 'streaming') {
      console.error('[IPC:Session] Dropping classic audio chunk during streaming ASR session')
      return
    }
    void deps.handleAudioChunk(payload).catch((error) => {
      console.error('[IPC:Session] Audio chunk processing failed:', error)
    })
  })

  ipcMain.on(IPC_CHANNELS.STREAMING_AUDIO_FRAME, (event, payload: unknown) => {
    if (!isFromBackgroundWindow(event)) return
    if (!isValidStreamingAudioFramePayload(payload)) {
      console.error('[IPC:Session] Dropping malformed streaming audio frame')
      return
    }
    if (deps.getCurrentSession()?.asrMode !== 'streaming') return
    deps.handleStreamingAudioFrame(payload)
  })

  ipcMain.on(IPC_CHANNELS.STREAMING_AUDIO_END, (event, payload: unknown) => {
    if (!isFromBackgroundWindow(event)) return
    if (!isValidStreamingAudioEndPayload(payload)) {
      console.error('[IPC:Session] Dropping malformed streaming audio end marker')
      return
    }
    if (deps.getCurrentSession()?.asrMode !== 'streaming') return
    void deps.handleStreamingAudioEnd(payload).catch((error) => {
      console.error('[IPC:Session] Streaming ASR finalization failed:', error)
    })
  })

  ipcMain.handle(IPC_CHANNELS.CANCEL_SESSION, (event, id: unknown) =>
    handleOverlayCancel(event.sender, id, deps.handleCancelSession),
  )
}
