import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isPastingLast, pasteLastDictation } from './paste-last'

const mocks = vi.hoisted(() => ({
  busy: false,
  translating: false,
  latest: vi.fn<() => string | undefined>(),
  inject: vi.fn<() => Promise<void>>(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../audio', () => ({ isSessionBusy: () => mocks.busy }))
vi.mock('../history-manager', () => ({ historyManager: { getLatestText: mocks.latest } }))
vi.mock('../i18n', () => ({ t: (key: string) => key }))
vi.mock('../translation/translator', () => ({
  translator: {
    get isTranslating() {
      return mocks.translating
    },
  },
}))
vi.mock('../text-injector', () => ({
  textInjector: { injectText: mocks.inject },
  AccessibilityError: class extends Error {},
}))
vi.mock('../window/overlay', () => ({
  hideOverlay: vi.fn(),
  showErrorAndHide: mocks.error,
  showOverlay: mocks.success,
}))

describe('paste last dictation', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.busy = mocks.translating = false
    mocks.latest.mockReturnValue('Hello\n你好')
  })

  it('inserts the saved result once and consumes concurrent requests', async () => {
    const first = pasteLastDictation()
    expect(isPastingLast()).toBe(true)
    await Promise.all([first, pasteLastDictation()])
    expect(mocks.inject).toHaveBeenCalledExactlyOnceWith('Hello\n你好')
    expect(mocks.success).toHaveBeenCalledWith({ status: 'success', transcript: 'Hello\n你好' })
    expect(isPastingLast()).toBe(false)
  })

  it('does not access history or replace the active HUD while busy', async () => {
    mocks.busy = true
    await pasteLastDictation()
    mocks.busy = false
    mocks.translating = true
    await pasteLastDictation()
    expect(mocks.latest).not.toHaveBeenCalled()
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('never reuses stale text after a failed read or clear', async () => {
    await pasteLastDictation()
    mocks.latest.mockReturnValueOnce(undefined).mockImplementationOnce(() => {
      throw new Error()
    })
    await pasteLastDictation()
    await pasteLastDictation()
    expect(mocks.inject).toHaveBeenCalledOnce()
    expect(mocks.error.mock.calls.map(([message]) => message)).toEqual([
      'hud.noLastDictation',
      'history.loadFailed',
    ])
  })

  it('releases the action after a failed injection', async () => {
    mocks.inject.mockRejectedValueOnce(new Error())
    await pasteLastDictation()
    expect(mocks.error).toHaveBeenCalledWith('hud.pasteFailed')
    expect(mocks.success).not.toHaveBeenCalled()
    expect(isPastingLast()).toBe(false)
  })
})
