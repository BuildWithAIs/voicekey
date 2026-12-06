import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { LOCAL_ASR } from '../shared/constants'
import { runLocalASR } from './local-asr-manager'

export async function transcribeLocalAudio(
  audioFilePath: string,
  requestId?: string,
): Promise<string> {
  const startTime = Date.now()
  if (!fs.existsSync(audioFilePath)) {
    throw new Error('Audio file not found')
  }

  if (requestId) console.log(`[ASR:Local] Request ID: ${requestId}`)
  console.log(`[ASR:Local] Running ${LOCAL_ASR.MODEL_NAME}`)

  const { stdout, stderr } = await runLocalASR(audioFilePath)
  if (stderr.trim().length > 0) {
    console.log(`[ASR:Local] Runtime log: ${stderr.trim()}`)
  }

  const text = stdout
    .replace(/<\|[^|]+?\|>/gu, '')
    .replace(/\r\n/g, '\n')
    .trim()
  const textHash = createHash('sha256').update(text, 'utf8').digest('hex')
  console.log('[ASR:Local] Text length:', text.length)
  console.log('[ASR:Local] Text hash (sha256):', textHash)
  console.log(`[ASR:Local] Total transcribe() call took ${Date.now() - startTime}ms`)

  return text
}
