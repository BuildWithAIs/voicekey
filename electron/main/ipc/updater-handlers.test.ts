import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/types'
import { registerUpdaterHandlers } from './updater-handlers'

type Handler = (event: { sender: object }, payload?: unknown) => unknown

const mocks = vi.hoisted(() => ({
  settings: {},
  openExternal: vi.fn(async (_url: string) => {}),
  handlers: new Map<string, Handler>(),
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => mocks.handlers.set(channel, handler) },
  shell: { openExternal: mocks.openExternal },
}))
vi.mock('../window/settings', () => ({
  getSettingsWindow: () => ({ webContents: mocks.settings }),
}))
vi.mock('../window/background', () => ({ getBackgroundWindow: () => null }))

async function invoke(channel: string, sender: object, payload?: string) {
  const handler = mocks.handlers.get(channel)
  if (!handler) throw new Error('Missing handler')
  return handler({ sender }, payload)
}

beforeEach(() => {
  vi.clearAllMocks()
  registerUpdaterHandlers()
})

describe('GitHub links', () => {
  it('opens only the Voice Key repository, ignoring renderer-supplied destinations', async () => {
    await invoke(IPC_CHANNELS.OPEN_REPOSITORY, mocks.settings, 'https://example.org')
    expect(mocks.openExternal).toHaveBeenCalledExactlyOnceWith(
      'https://github.com/BuildWithAIs/voicekey',
    )
  })

  it('rejects repository requests from other windows', async () => {
    await expect(invoke(IPC_CHANNELS.OPEN_REPOSITORY, {})).rejects.toThrow('settings window')
    expect(mocks.openExternal).not.toHaveBeenCalled()
  })

  it('propagates browser launch failures to the sidebar', async () => {
    mocks.openExternal.mockRejectedValueOnce(new Error('No browser'))
    await expect(invoke(IPC_CHANNELS.OPEN_REPOSITORY, mocks.settings)).rejects.toThrow('No browser')
  })

  it('keeps update links restricted to releases', async () => {
    const repo = 'https://github.com/BuildWithAIs/voicekey'
    await invoke(IPC_CHANNELS.OPEN_EXTERNAL, mocks.settings, repo)
    expect(mocks.openExternal).toHaveBeenLastCalledWith(`${repo}/releases`)
    const tag = `${repo}/releases/tag/v0.3.5`
    await invoke(IPC_CHANNELS.OPEN_EXTERNAL, mocks.settings, tag)
    expect(mocks.openExternal).toHaveBeenLastCalledWith(tag)
  })
})
