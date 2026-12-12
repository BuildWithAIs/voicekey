import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS, type ASRConfig } from '../../shared/types'
import { registerConfigHandlers } from './config-handlers'

type Handler = (event: { sender: object }, payload?: string) => Promise<unknown>
const mocks = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  settings: { isDestroyed: () => true },
  getASRConfig: vi.fn<() => ASRConfig>(),
  setASRConfig: vi.fn(),
  localStatus: vi.fn(),
  download: vi.fn(),
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => mocks.handlers.set(channel, handler) },
}))
vi.mock('../window/settings', () => ({
  getSettingsWindow: () => ({ webContents: mocks.settings }),
}))
vi.mock('../window/background', () => ({ getBackgroundWindow: () => null }))
vi.mock('../config-manager', () => ({ configManager: mocks }))
vi.mock('../audio', () => ({ isSessionBusy: () => false }))
vi.mock('../i18n', () => ({}))
vi.mock('../local-asr-manager', () => ({
  getLocalASRStatus: mocks.localStatus,
  releaseLocalASR: vi.fn(),
  downloadLocalASRAssets: mocks.download,
}))
vi.mock('../qwen3-asr-manager', () => ({
  getQwen3ASRStatus: () => ({ ready: false }),
  releaseQwen3ASR: vi.fn(),
  cancelQwen3ASRDownload: vi.fn(),
  downloadQwen3ASRAssets: mocks.download,
}))
vi.mock('../streaming-asr-manager', () => ({
  getStreamingASRStatus: () => ({ ready: false }),
  releaseStreamingASR: vi.fn(),
  downloadStreamingASRAssets: mocks.download,
}))

async function invoke(channel: string, payload?: string) {
  const handler = mocks.handlers.get(channel)
  if (!handler) throw new Error('Missing model handler')
  return handler({ sender: mocks.settings }, payload)
}

describe('first model activation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getASRConfig.mockReturnValue({ classicModel: 'sensevoice', streamingEnabled: false })
    mocks.localStatus.mockReturnValue({ ready: false })
    mocks.download.mockResolvedValue({ ready: true })
    registerConfigHandlers()
  })

  it.each([
    [IPC_CHANNELS.QWEN3_ASR_DOWNLOAD, { classicModel: 'qwen3-asr' }],
    [IPC_CHANNELS.STREAMING_ASR_DOWNLOAD, { streamingEnabled: true }],
  ] as const)('enables %s even after settings closes', async (channel, patch) => {
    await invoke(channel)
    expect(mocks.setASRConfig).toHaveBeenCalledExactlyOnceWith(patch)
  })

  it('leaves a previously installed model or explicit choice alone', async () => {
    mocks.localStatus.mockReturnValueOnce({ ready: true })
    await invoke(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD)
    mocks.getASRConfig.mockReturnValueOnce({ streamingEnabled: true, classicModel: 'sensevoice' })
    await invoke(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD)
    expect(mocks.setASRConfig).not.toHaveBeenCalled()
  })

  it('does not change mode after incomplete, failed or cancelled downloads', async () => {
    mocks.download.mockResolvedValueOnce({ ready: false })
    await invoke(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD)
    mocks.download.mockRejectedValueOnce(new Error('verification failed'))
    await expect(invoke(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD)).rejects.toThrow('verification failed')
    mocks.download.mockImplementationOnce(async () => {
      await invoke(IPC_CHANNELS.ASR_DOWNLOAD_CANCEL, 'qwen3-asr')
      return { ready: true }
    })
    await invoke(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD)
    expect(mocks.setASRConfig).not.toHaveBeenCalled()
  })
})
