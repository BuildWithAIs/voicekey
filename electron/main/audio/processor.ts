import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { LOW_VOLUME_GAIN_DB } from '../../shared/constants'
import type {
  AudioChunkPayload,
  StreamingAudioEndPayload,
  StreamingAudioFramePayload,
} from '../../shared/types'
import { transcribeLocalAudio } from '../asr-provider'
import { historyManager } from '../history-manager'
import { t } from '../i18n'
import { showNotification } from '../notification'
import type { TextRefiner } from '../refine'
import { finishStreamingASRSession, pushStreamingAudioFrame } from '../streaming-asr-manager'
import { AccessibilityError, textInjector } from '../text-injector'
import { hideOverlay, showErrorAndHide, showOverlay, updateOverlay } from '../window/overlay'
import { convertToWAV } from './converter'
import {
  clearSession,
  failRecordingSession,
  getCurrentSession,
  updateSession,
} from './session-manager'

type ProcessorDeps = {
  getRefineService?: () => TextRefiner | null
}

type ActiveClassicJob = {
  controller: AbortController
  tempFiles: Set<string>
  aborted: boolean
}

let deps: ProcessorDeps = {}
const classicJobs = new Map<string, ActiveClassicJob>()
const streamingFinalMarkers = new Set<string>()
let historySaveWarningShown = false

export function initProcessor(dependencies: ProcessorDeps): void {
  deps = dependencies
  console.log('[Audio:Processor] Initialized')
}

export async function handleAudioChunk(payload: AudioChunkPayload): Promise<void> {
  const { sessionId } = payload
  if (!isSessionUsable(sessionId) || classicJobs.has(sessionId)) return

  const job: ActiveClassicJob = {
    controller: new AbortController(),
    tempFiles: new Set(),
    aborted: false,
  }
  classicJobs.set(sessionId, job)

  try {
    const rawText = await transcribeClassicChunk(payload, job)
    if (job.aborted || !isSessionUsable(sessionId)) return
    await finalizeTranscription(sessionId, rawText)
  } catch (error) {
    if (!job.aborted) {
      job.aborted = true
      failActiveSession(sessionId, error)
    }
  } finally {
    cleanupTempFiles(job)
    classicJobs.delete(sessionId)
  }
}

export function handleStreamingAudioFrame(payload: StreamingAudioFramePayload): void {
  if (!isSessionUsable(payload.sessionId)) return
  pushStreamingAudioFrame(payload)
}

export async function handleStreamingAudioEnd(payload: StreamingAudioEndPayload): Promise<void> {
  if (streamingFinalMarkers.has(payload.sessionId)) return
  streamingFinalMarkers.add(payload.sessionId)

  try {
    if (!isSessionUsable(payload.sessionId)) return
    const rawText = await finishStreamingASRSession(payload.sessionId, payload.sequence)
    await finalizeTranscription(payload.sessionId, rawText)
  } catch (error) {
    failActiveSession(payload.sessionId, error)
  } finally {
    streamingFinalMarkers.delete(payload.sessionId)
  }
}

async function transcribeClassicChunk(
  payload: AudioChunkPayload,
  job: ActiveClassicJob,
): Promise<string> {
  if (payload.buffer.byteLength === 0) {
    console.warn(`[Audio:Processor] Chunk for ${payload.sessionId} is empty`)
    return ''
  }

  const timestamp = Date.now()
  const baseName = `voice-key-${payload.sessionId}-${payload.chunkIndex}-${timestamp}`
  const tempDir = app.getPath('temp')
  const tempInputPath = path.join(tempDir, `${baseName}.${resolveAudioExtension(payload.mimeType)}`)
  const tempOutputPath = path.join(tempDir, `${baseName}.wav`)
  job.tempFiles.add(tempInputPath)
  job.tempFiles.add(tempOutputPath)

  const inputBuffer = Buffer.from(payload.buffer)
  console.log(
    `[Audio:Processor] Received audio for ${payload.sessionId}: ${inputBuffer.length} bytes`,
  )

  fs.writeFileSync(tempInputPath, inputBuffer)

  const lowVolumeMode = getCurrentSession()?.lowVolumeMode ?? false
  await convertToWAV(tempInputPath, tempOutputPath, {
    signal: job.controller.signal,
    gainDb: lowVolumeMode ? LOW_VOLUME_GAIN_DB : undefined,
  })

  if (job.aborted || !isSessionUsable(payload.sessionId)) return ''

  const text = await transcribeLocalAudio(
    tempOutputPath,
    `${payload.sessionId}-chunk-${payload.chunkIndex}`,
  )
  console.log(`[Audio:Processor] Transcription received (length: ${text.length})`)
  return text
}

async function finalizeTranscription(sessionId: string, rawText: string): Promise<void> {
  if (!isSessionUsable(sessionId)) {
    console.log(`[Audio:Processor] Session ${sessionId} is no longer active during finalize`)
    return
  }

  if (rawText.trim().length === 0) {
    console.warn('[Audio:Processor] Final transcript is empty, skipping refine/history/injection')
    updateSession({ transcription: '', status: 'completed' })
    // A brief tap of a modifier-only shortcut is often unrelated to dictation.
    if ((getCurrentSession()?.duration ?? 0) < 500) hideOverlay()
    else showErrorAndHide(t('hud.noSpeech'), 2500)
    await clearSession(sessionId)
    return
  }

  let finalText = rawText
  let fallback: 'translation' | 'refinement' | undefined
  const refineService = deps.getRefineService?.() ?? null
  if (refineService?.isEnabled()) {
    const translating = refineService.isDictationTranslationEnabled()
    fallback = translating ? 'translation' : 'refinement'
    if (refineService.hasValidConfig()) {
      if (!isSessionUsable(sessionId)) return
      try {
        updateOverlay({
          status: 'processing',
          processingStage: translating ? 'translating' : 'refining',
          processingTotalStages: 2,
          transcript: rawText,
        })
        const refined = await refineService.refineText(rawText)
        if (refined.trim().length > 0) {
          finalText = refined
          fallback = undefined
        } else {
          console.warn('[Audio:Processor] Refinement returned empty text, using raw transcription')
        }
      } catch {
        console.warn('[Audio:Processor] Text processing failed, keeping the original')
      }
    } else {
      console.warn('[Audio:Processor] Text processing enabled but config is incomplete, skipped')
    }
  }

  if (!isSessionUsable(sessionId)) return

  const lineBreakCount = finalText.match(/\r\n|\r|\n/gu)?.length ?? 0
  console.log('[Audio:Processor] Final text formatting:', {
    length: finalText.length,
    hasLineBreaks: lineBreakCount > 0,
    lineBreakCount,
  })

  updateSession({ transcription: finalText, status: 'completed' })

  let saved = false
  try {
    historyManager.add({ text: finalText, duration: getCurrentSession()?.duration })
    saved = true
  } catch (error) {
    console.error(
      '[Audio:Processor] Failed to save history:',
      error instanceof Error ? error.name : 'UnknownError',
    )
    if (!historySaveWarningShown) {
      historySaveWarningShown = true
      showNotification(t('history.storageWarningTitle'), t('history.storageWriteFailedMessage'))
    }
  }

  if (!isSessionUsable(sessionId)) return

  // Never substitute source text in a field where the user requested a translation.
  if (fallback === 'translation') {
    showErrorAndHide(t(saved ? 'hud.translationSaved' : 'hud.translationLost'))
    await clearSession(sessionId)
    return
  }

  // Electron's non-focusable HUD can retain the Wayland keyboard surface on some
  // Hyprland versions. Hide it before synthetic paste so the target app gets input.
  hideOverlay()
  try {
    await textInjector.injectText(finalText)
    if (!isSessionUsable(sessionId)) return
    if (fallback === 'refinement') showErrorAndHide(t('hud.refinementSkipped'), 2500)
    else showOverlay({ status: 'success', transcript: finalText })
  } catch (error) {
    if (!isSessionUsable(sessionId)) return
    const message =
      error instanceof AccessibilityError
        ? 'errors.accessibilityRequired'
        : saved
          ? 'hud.injectionFailed'
          : 'hud.injectionLost'
    showErrorAndHide(t(message))
  }
  await clearSession(sessionId)
}

export function hasReceivedFinalChunk(sessionId: string): boolean {
  return classicJobs.has(sessionId)
}

export function hasReceivedStreamingFinal(sessionId: string): boolean {
  return streamingFinalMarkers.has(sessionId)
}

export function abortChunkSession(sessionId: string): void {
  const job = classicJobs.get(sessionId)
  if (!job) return
  job.aborted = true
  job.controller.abort()
}

function failActiveSession(sessionId: string, error: unknown): void {
  failRecordingSession(sessionId, error instanceof Error ? error.message : t('errors.generic'))
}

function cleanupTempFiles(job: ActiveClassicJob): void {
  for (const filePath of job.tempFiles) {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
    } catch (error) {
      console.error(`[Audio:Processor] Cleanup failed for ${filePath}:`, error)
    }
  }
  job.tempFiles.clear()
}

function resolveAudioExtension(mimeType: string): string {
  const normalized = mimeType.toLowerCase()
  if (normalized.includes('wav')) return 'wav'
  if (normalized.includes('mpeg') || normalized.includes('mp3')) return 'mp3'
  if (normalized.includes('ogg')) return 'ogg'
  return 'webm'
}

function isSessionUsable(sessionId: string): boolean {
  const session = getCurrentSession()
  return Boolean(session && session.id === sessionId && session.status !== 'error')
}
