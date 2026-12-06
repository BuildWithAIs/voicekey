import { app } from 'electron'
import { createRequire } from 'node:module'
import { RECORDING } from '../../shared/constants'
import { t } from '../i18n'
import { hideOverlay, updateOverlay } from '../window/overlay'

interface FfmpegCommand {
  toFormat(format: string): FfmpegCommand
  audioCodec(codec: string): FfmpegCommand
  audioFrequency(frequency: number): FfmpegCommand
  audioChannels(channels: number): FfmpegCommand
  audioFilters(filter: string): FfmpegCommand
  on(event: 'start' | 'end', listener: () => void): FfmpegCommand
  on(event: 'error', listener: (error: Error) => void): FfmpegCommand
  save(outputPath: string): void
  kill(signal: string): void
}

type FfmpegFactory = {
  (inputPath: string): FfmpegCommand
  setFfmpegPath: (ffmpegPath: string) => void
}

let ffmpeg: FfmpegFactory
let ffmpegInitialized = false

export interface ConvertToWAVOptions {
  gainDb?: number
  signal?: AbortSignal
}

function ensureFfmpegInitialized(): void {
  if (ffmpegInitialized) return

  try {
    const require = createRequire(import.meta.url)
    const ffmpegModule = require('fluent-ffmpeg') as FfmpegFactory
    const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg')
    let ffmpegPath = ffmpegInstaller.path

    // Production builds unpack native ffmpeg under app.asar.unpacked.
    if (app.isPackaged) {
      ffmpegPath = ffmpegPath.replace('app.asar', 'app.asar.unpacked')
    }

    ffmpeg = ffmpegModule
    ffmpeg.setFfmpegPath(ffmpegPath)
    ffmpegInitialized = true
    console.log('[Audio:Converter] FFmpeg initialized with path:', ffmpegPath)
  } catch (error) {
    console.error('[Audio:Converter] Failed to initialize FFmpeg:', error)
    updateOverlay({ status: 'error', message: t('errors.ffmpegInitFailed') })
    setTimeout(() => hideOverlay(), 2000)
    throw error
  }
}

export function convertToWAV(
  inputPath: string,
  outputPath: string,
  options?: ConvertToWAVOptions,
): Promise<void> {
  const startTime = Date.now()
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(new Error('Audio conversion cancelled'))
      return
    }
    ensureFfmpegInitialized()

    console.log('[Audio:Converter] Converting audio to WAV...', {
      inputPath,
      outputPath,
      gainDb: options?.gainDb,
    })

    const command = ffmpeg(inputPath)
      .toFormat('wav')
      .audioCodec('pcm_s16le')
      .audioFrequency(16000)
      .audioChannels(1)

    if (typeof options?.gainDb === 'number') {
      command.audioFilters(`volume=${options.gainDb}dB,alimiter=limit=0.95:level=false`)
    }

    let aborted = false
    const abort = () => {
      aborted = true
      command.kill('SIGKILL')
    }
    const timeout = setTimeout(abort, RECORDING.WORKER_TIMEOUT_MS)
    options?.signal?.addEventListener('abort', abort, { once: true })
    const cleanup = () => {
      clearTimeout(timeout)
      options?.signal?.removeEventListener('abort', abort)
    }

    command
      .on('start', () => {
        if (aborted || options?.signal?.aborted) command.kill('SIGKILL')
      })
      .on('end', () => {
        cleanup()
        if (aborted || options?.signal?.aborted) {
          reject(new Error('Audio conversion cancelled or timed out'))
          return
        }
        console.log(`[Audio:Converter] Conversion completed in ${Date.now() - startTime}ms`)
        resolve()
      })
      .on('error', (err: Error) => {
        cleanup()
        console.error(`[Audio:Converter] Conversion failed after ${Date.now() - startTime}ms:`, err)
        reject(err)
      })
      .save(outputPath)
  })
}
