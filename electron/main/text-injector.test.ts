import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clipboard } from 'electron'
import { AccessibilityError, textInjector } from './text-injector'

const mocks = vi.hoisted(() => ({
  trusted: vi.fn(() => true),
  type: vi.fn(),
  shortcut: vi.fn(),
  hyprland: vi.fn(() => false),
  wlPaste: vi.fn(),
  text: '',
  image: false,
}))

vi.mock('electron', () => ({
  systemPreferences: { isTrustedAccessibilityClient: mocks.trusted },
  ClipboardItem: class {
    constructor(readonly data: Record<string, Blob>) {}
  },
  clipboard: {
    read: async () => {
      if (mocks.image) return [{ types: ['image/png'] }]
      if (!mocks.text) return []
      return [{ types: ['text/plain'], getType: async () => new Blob([mocks.text]) }]
    },
    readText: async () => mocks.text,
    writeText: async (value: string) => {
      mocks.text = value
    },
    write: async ([item]: { data: Record<string, Blob> }[]) => {
      mocks.text = await item.data['text/plain'].text()
    },
  },
}))
vi.mock('./i18n', () => ({ t: (key: string) => key }))
vi.mock('./platform/hyprland-integration', () => ({
  hyprlandIntegration: { isActiveSession: mocks.hyprland, pasteClipboardText: mocks.wlPaste },
}))
vi.mock('./platform/native-keyboard', () => ({
  sendNativeClipboardShortcut: mocks.shortcut,
  typeWithNativeKeyboard: mocks.type,
  probeNativeKeyboard: vi.fn(),
}))

const originalPlatform = process.platform
const setPlatform = (value: NodeJS.Platform) =>
  Object.defineProperty(process, 'platform', { value })

describe('text injection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    setPlatform('darwin')
    mocks.text = 'original'
    mocks.image = false
    mocks.trusted.mockReturnValue(true)
    mocks.hyprland.mockReturnValue(false)
  })

  afterEach(() => {
    setPlatform(originalPlatform)
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('checks Accessibility without prompting at startup and before each injection', async () => {
    mocks.trusted.mockReturnValue(false)
    expect(await textInjector.checkPermissions()).toEqual({
      hasPermission: false,
      message: 'errors.accessibilityRequired',
    })
    expect(mocks.trusted).toHaveBeenCalledWith(false)
    const denied = expect(textInjector.injectText('one\ntwo')).rejects.toBeInstanceOf(
      AccessibilityError,
    )
    await vi.runAllTimersAsync()
    await denied
    expect(mocks.shortcut).not.toHaveBeenCalled()
    expect(mocks.text).toBe('original')

    mocks.trusted.mockReturnValue(true)
    const granted = textInjector.injectText('hello')
    await vi.runAllTimersAsync()
    await granted
    expect(mocks.type).toHaveBeenCalledWith('hello')
  })

  it('stops before writing if clipboard contents changed during capture', async () => {
    vi.spyOn(clipboard, 'read').mockImplementationOnce(async () => {
      mocks.text = 'new copy'
      return []
    })
    const write = vi.spyOn(clipboard, 'writeText')
    const rejected = expect(textInjector.injectText('one\ntwo')).rejects.toThrow(
      'Text injection failed',
    )
    await vi.runAllTimersAsync()
    await rejected
    expect(write).not.toHaveBeenCalled()
    expect(mocks.text).toBe('new copy')
  })

  it('does not paste a concurrent copy or restore over it', async () => {
    const rejected = expect(textInjector.injectText('one\ntwo')).rejects.toThrow(
      'Text injection failed',
    )
    await vi.advanceTimersByTimeAsync(120)
    expect(mocks.text).toBe('one\ntwo')
    mocks.text = 'new copy'
    await vi.runAllTimersAsync()
    await rejected
    expect(mocks.shortcut).not.toHaveBeenCalled()
    expect(mocks.text).toBe('new copy')
  })

  it('accepts Windows line endings and leaves post-paste copies intact', async () => {
    setPlatform('win32')
    const pending = textInjector.injectText('one\ntwo')
    await vi.advanceTimersByTimeAsync(120)
    mocks.text = 'one\r\ntwo'
    await vi.advanceTimersByTimeAsync(40)
    expect(mocks.shortcut).toHaveBeenCalledWith('paste')
    mocks.text = 'new copy'
    await vi.runAllTimersAsync()
    await pending
    expect(mocks.text).toBe('new copy')
    expect(mocks.trusted).not.toHaveBeenCalled()
  })

  it('restores the clipboard when sending the paste shortcut fails', async () => {
    mocks.shortcut.mockRejectedValueOnce(new Error('unavailable'))
    const rejected = expect(textInjector.injectText('one\ntwo')).rejects.toThrow(
      'Text injection failed',
    )
    await vi.runAllTimersAsync()
    await rejected
    expect(mocks.text).toBe('original')
  })

  it('does not report a failed paste if only restoring the clipboard failed', async () => {
    vi.spyOn(clipboard, 'write').mockRejectedValueOnce(new Error('clipboard busy'))
    const pending = textInjector.injectText('one\ntwo')
    await vi.runAllTimersAsync()
    await pending
    expect(mocks.shortcut).toHaveBeenCalledWith('paste')
  })

  it.each([false, true])(
    'restores after wl-copy exits unless a new image exists (%s)',
    async (image) => {
      setPlatform('linux')
      mocks.hyprland.mockReturnValue(true)
      mocks.wlPaste.mockImplementationOnce(async () => {
        mocks.text = ''
        mocks.image = image
      })
      const pending = textInjector.injectText('你好')
      await vi.runAllTimersAsync()
      await pending
      expect(mocks.wlPaste).toHaveBeenCalledWith('你好')
      expect(mocks.shortcut).not.toHaveBeenCalled()
      expect(mocks.text).toBe(image ? '' : 'original')
    },
  )
})
