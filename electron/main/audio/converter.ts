import { app } from 'electron'
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { RECORDING } from '../../shared/constants'
import { t } from '../i18n'
import { hideOverlay, updateOverlay } from '../window/overlay'

const runFfmpeg = promisify(execFile)

export interface ConvertToWAVOptions {
  gainDb?: number
  signal?: AbortSignal
}

function getFfmpegPath(): string {
  try {
    const require = createRequire(import.meta.url)
    const { path } =
      require('@ffmpeg-installer/ffmpeg') as typeof import('@ffmpeg-installer/ffmpeg')
    return app.isPackaged ? path.replace('app.asar', 'app.asar.unpacked') : path
  } catch (error) {
    console.error('[Audio:Converter] Failed to initialize FFmpeg:', error)
    updateOverlay({ status: 'error', message: t('errors.ffmpegInitFailed') })
    setTimeout(() => hideOverlay(), 2000)
    throw error
  }
}

export async function convertToWAV(
  inputPath: string,
  outputPath: string,
  options?: ConvertToWAVOptions,
): Promise<void> {
  if (options?.signal?.aborted) throw new Error('Audio conversion cancelled')
  const args = ['-nostdin', '-loglevel', 'error', '-y', '-i', inputPath, '-vn']
  if (typeof options?.gainDb === 'number') {
    args.push('-af', `volume=${options.gainDb}dB,alimiter=limit=0.95:level=false`)
  }
  args.push('-acodec', 'pcm_s16le', '-ar', '16000', '-ac', '1', '-f', 'wav', outputPath)

  await runFfmpeg(getFfmpegPath(), args, {
    signal: options?.signal,
    timeout: RECORDING.WORKER_TIMEOUT_MS,
    killSignal: 'SIGKILL',
    windowsHide: true,
  })
}
