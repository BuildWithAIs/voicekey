import workerThreads from 'node:worker_threads'
import { syncBuiltinESMExports } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RECORDING, STREAMING_ASR } from '../shared/constants'

type TestWorker = EventEmitter & {
  postMessage: ReturnType<typeof vi.fn>
  terminate: ReturnType<typeof vi.fn>
}
const mocks = vi.hoisted(() => ({
  workers: [] as TestWorker[],
  reply: true,
  directory: '',
  qwen3Ready: false,
  runQwen3ASRPcm: vi.fn(async () => ({ stdout: 'Refined by Qwen3.', stderr: '' })),
  cancelQwen3ASR: vi.fn(async () => {}),
}))
vi.mock('electron', () => ({ app: { isPackaged: true } }))
vi.mock('./config-manager', () => ({ configManager: { getUserDictionary: () => [] } }))
vi.mock('./qwen3-asr-manager', () => ({
  getQwen3ASRStatus: () => ({ ready: mocks.qwen3Ready }),
  runQwen3ASRPcm: mocks.runQwen3ASRPcm,
  cancelQwen3ASR: mocks.cancelQwen3ASR,
}))
vi.mock('./asr-model-storage', () => ({
  getASRModelStorageDir: () => mocks.directory,
  removeManagedASRInstallDir: vi.fn(),
}))
vi.mock('./asr-runtime-policy', () => ({
  getASRThreadCount: () => 2,
  watchASRMemory: () => () => {},
  getASRIdleTimeout: () => 60_000,
}))
vi.mock('./i18n', () => ({ t: (key: string) => key }))
class FakeWorker extends EventEmitter {
  postMessage = vi.fn((message: { id?: number; command: string }) => {
    if (mocks.reply && message.id)
      queueMicrotask(() =>
        this.emit('message', {
          id: message.id,
          ok: true,
          result: message.command === 'finish' ? { text: 'Hello.' } : undefined,
        }),
      )
  })
  terminate = vi.fn(async () => 0)
  constructor() {
    super()
    mocks.workers.push(this)
  }
}
import {
  startStreamingASRSession,
  pushStreamingAudioFrame,
  cancelStreamingASRSession,
  finishStreamingASRSession,
  releaseStreamingASR,
} from './streaming-asr-manager'
const frame = (sequence: number) => ({
  sessionId: 'session-test',
  sequence,
  sampleRate: 16_000,
  buffer: new Float32Array(1600).buffer,
})
describe('streaming consumption budgets', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    // eslint-disable-next-line prefer-arrow-callback -- Vitest 4 requires constructible Worker mocks.
    vi.spyOn(workerThreads, 'Worker').mockImplementation(function () {
      return new FakeWorker() as unknown as workerThreads.Worker
    })
    syncBuiltinESMExports()
    mocks.reply = true
    mocks.qwen3Ready = false
    mocks.runQwen3ASRPcm.mockReset()
    mocks.runQwen3ASRPcm.mockResolvedValue({ stdout: 'Refined by Qwen3.', stderr: '' })
    mocks.cancelQwen3ASR.mockClear()
    mocks.workers.length = 0
    mocks.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'voicekey-stream-test-'))
    const modelDir = path.join(
      mocks.directory,
      'x-asr-480ms',
      'models',
      STREAMING_ASR.MODEL_VERSION,
    )
    fs.mkdirSync(modelDir, { recursive: true })
    for (const file of STREAMING_ASR.MODEL_FILES) {
      const filePath = path.join(modelDir, file.name)
      fs.writeFileSync(filePath, '')
      fs.truncateSync(filePath, file.sizeBytes)
    }
    fs.writeFileSync(
      path.join(modelDir, 'model.json'),
      JSON.stringify({
        version: STREAMING_ASR.HEALTH_CHECK_VERSION,
        modelVersion: STREAMING_ASR.MODEL_VERSION,
      }),
    )
  })
  afterEach(async () => {
    await cancelStreamingASRSession('session-test')
    await releaseStreamingASR()
    vi.useRealTimers()
    vi.restoreAllMocks()
    syncBuiltinESMExports()
    fs.rmSync(mocks.directory, { recursive: true, force: true })
  })
  it('fails explicitly when unconsumed audio exceeds its time budget', async () => {
    const onError = vi.fn()
    await startStreamingASRSession('session-test', { onPartial: vi.fn(), onError })
    for (let sequence = 0; sequence < 60; sequence++) pushStreamingAudioFrame(frame(sequence))
    expect(onError).toHaveBeenCalledOnce()
    expect(onError.mock.calls[0][0].message).toBe('errors.asrOverloaded')
  })
  it('reclaims the budget when the worker acknowledges consumption', async () => {
    const onError = vi.fn()
    await startStreamingASRSession('session-test', { onPartial: vi.fn(), onError })
    for (let sequence = 0; sequence < 200; sequence++) {
      pushStreamingAudioFrame(frame(sequence))
      mocks.workers[0].emit('message', { event: 'consumed', sessionId: 'session-test', sequence })
    }
    expect(onError).not.toHaveBeenCalled()
  })
  it('terminates immediately on cancellation instead of posting a cancel behind audio', async () => {
    await startStreamingASRSession('session-test', { onPartial: vi.fn(), onError: vi.fn() })
    pushStreamingAudioFrame(frame(0))
    await cancelStreamingASRSession('session-test')
    expect(mocks.workers[0].terminate).toHaveBeenCalledOnce()
    expect(
      mocks.workers[0].postMessage.mock.calls.some(([message]) => message.command === 'cancel'),
    ).toBe(false)
  })
  it('rejects a missing last audio frame instead of injecting truncated text', async () => {
    await startStreamingASRSession('session-test', { onPartial: vi.fn(), onError: vi.fn() })
    await expect(finishStreamingASRSession('session-test', 1)).rejects.toThrow(
      'errors.audioSequence',
    )
    expect(mocks.workers[0].terminate).toHaveBeenCalledOnce()
  })
  it('buffers cold-start audio separately and tightens the budget after catching up', async () => {
    mocks.reply = false
    const onError = vi.fn()
    const starting = startStreamingASRSession('session-test', { onPartial: vi.fn(), onError })
    for (let sequence = 0; sequence < 80; sequence++) pushStreamingAudioFrame(frame(sequence))
    expect(onError).not.toHaveBeenCalled()
    const request = mocks.workers[0].postMessage.mock.calls[0][0]
    mocks.workers[0].emit('message', { id: request.id, ok: true })
    await starting
    for (let sequence = 0; sequence < 80; sequence++)
      mocks.workers[0].emit('message', { event: 'consumed', sessionId: 'session-test', sequence })
    for (let sequence = 80; sequence < 140; sequence++) pushStreamingAudioFrame(frame(sequence))
    expect(onError).toHaveBeenCalledOnce()
  })
  it('fails if the recognizer never catches up after cold loading', async () => {
    mocks.reply = false
    const onError = vi.fn()
    const starting = startStreamingASRSession('session-test', { onPartial: vi.fn(), onError })
    for (let sequence = 0; sequence < 80; sequence++) pushStreamingAudioFrame(frame(sequence))
    const request = mocks.workers[0].postMessage.mock.calls[0][0]
    mocks.workers[0].emit('message', { id: request.id, ok: true })
    await starting
    await vi.advanceTimersByTimeAsync(RECORDING.STREAMING_CATCHUP_TIMEOUT_MS + 1)
    pushStreamingAudioFrame(frame(80))
    expect(onError).toHaveBeenCalledOnce()
  })
  it('times out and destroys a hung worker during startup', async () => {
    mocks.reply = false
    const start = startStreamingASRSession('session-test', { onPartial: vi.fn(), onError: vi.fn() })
    const rejection = expect(start).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(RECORDING.WORKER_TIMEOUT_MS)
    await rejection
    expect(mocks.workers[0].terminate).toHaveBeenCalledOnce()
  })
  it('runs a Qwen3 second pass on captured PCM when Qwen3-ASR is ready', async () => {
    mocks.qwen3Ready = true
    const onPartial = vi.fn()
    await startStreamingASRSession('session-test', { onPartial, onError: vi.fn() })
    pushStreamingAudioFrame(frame(0))
    pushStreamingAudioFrame(frame(1))

    const finalText = await finishStreamingASRSession('session-test', 2)

    expect(mocks.runQwen3ASRPcm).toHaveBeenCalledOnce()
    const [sampleRate, samples] = mocks.runQwen3ASRPcm.mock.calls[0] as unknown as [
      number,
      Float32Array,
    ]
    expect(sampleRate).toBe(16_000)
    expect(samples).toBeInstanceOf(Float32Array)
    expect(samples.length).toBe(3200)
    expect(finalText).toBe('Refined by Qwen3.')
    expect(onPartial).toHaveBeenLastCalledWith('Refined by Qwen3.')
  })
  it('falls back to the streaming draft if Qwen3 second-pass refinement fails', async () => {
    mocks.qwen3Ready = true
    mocks.runQwen3ASRPcm.mockRejectedValueOnce(new Error('qwen3 failed'))
    const onPartial = vi.fn()
    await startStreamingASRSession('session-test', { onPartial, onError: vi.fn() })
    pushStreamingAudioFrame(frame(0))

    const finalText = await finishStreamingASRSession('session-test', 1)

    expect(finalText).toBe('Hello.')
  })
})
