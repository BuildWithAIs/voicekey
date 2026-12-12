import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  paste: vi.fn(),
  pasting: false,
  register: vi.fn((_key: string, _callback: () => void) => true),
  translating: false,
  key: 'Command+Alt',
  session: null as { id: string; status: string } | null,
  start: vi.fn(),
  stop: vi.fn(),
  listeners: new Map<string, (event: { type: number; keycode: number }) => void>(),
}))

vi.mock('uiohook-napi', () => ({
  UiohookKey: {
    Shift: 42,
    ShiftRight: 54,
    Ctrl: 29,
    CtrlRight: 3613,
    Alt: 56,
    AltRight: 3640,
    Meta: 3675,
    MetaRight: 3676,
    Space: 57,
    A: 30,
    V: 47,
  },
  uIOhook: {
    on: (name: string, callback: (event: { type: number; keycode: number }) => void) =>
      mocks.listeners.set(name, callback),
    start: vi.fn(),
    stop: vi.fn(),
  },
}))
vi.mock('../config-manager', () => ({
  configManager: {
    getHotkeyConfig: () => ({ pttKey: mocks.key, pasteLastKey: 'Command+Control+V' }),
    getTranslationConfig: () => ({ enabled: false }),
  },
}))
vi.mock('../hotkey-manager', () => ({ hotkeyManager: { register: mocks.register } }))
vi.mock('../i18n', () => ({ t: (key: string) => key }))
vi.mock('../notification', () => ({ showNotification: vi.fn() }))
vi.mock('./paste-last', () => ({
  isPastingLast: () => mocks.pasting,
  canPasteLast: () => !mocks.pasting && !mocks.session && !mocks.translating,
  pasteLastDictation: mocks.paste,
}))
vi.mock('../window', () => ({ createSettingsWindow: vi.fn() }))
vi.mock('../translation/translator', () => ({
  translator: {
    translate: vi.fn(),
    get isTranslating() {
      return mocks.translating
    },
  },
}))
vi.mock('../platform/hyprland-integration', () => ({
  hyprlandIntegration: { isActiveSession: () => false },
}))
vi.mock('../audio', () => ({
  getCurrentSession: () => mocks.session,
  handleStartRecording: mocks.start,
  handleStopRecording: mocks.stop,
}))

import { ioHookManager } from '../iohook-manager'
import { registerGlobalHotkeys } from './ptt-handler'

function input(name: 'keydown' | 'keyup', keycode: number): void {
  const listener = mocks.listeners.get(name)
  if (!listener) throw new Error('Native keyboard listener was not registered')
  listener({ type: name === 'keydown' ? 4 : 5, keycode })
}
const down = (keycode: number) => input('keydown', keycode)
const up = (keycode: number) => input('keyup', keycode)

describe('native push-to-talk hold lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mocks.translating = false
    mocks.pasting = false
    mocks.key = 'Command+Alt'
    mocks.session = null
    mocks.start.mockImplementation(() => {
      if (!mocks.session) mocks.session = { id: 'test-session', status: 'recording' }
    })
    mocks.stop.mockImplementation(() => {
      if (mocks.session) mocks.session.status = 'processing'
    })
  })
  afterEach(() => {
    ioHookManager.removeAllListeners()
    ioHookManager.stop()
    vi.useRealTimers()
  })

  async function holdPasteShortcut() {
    await registerGlobalHotkeys()
    const trigger = mocks.register.mock.calls.find(([key]) => key === 'Command+Control+V')?.[1]
    if (!trigger) throw new Error('Paste last shortcut was not registered')
    down(3675)
    down(29)
    down(47)
    trigger()
    return trigger
  }

  it('pastes once after every key is released, even with auto-repeat', async () => {
    const repeat = await holdPasteShortcut()
    down(47)
    repeat()
    up(47)
    up(3675)
    expect(mocks.paste).not.toHaveBeenCalled()
    up(29)
    expect(mocks.paste).toHaveBeenCalledOnce()
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('discards a busy chord even if processing ends while held', async () => {
    mocks.session = { id: 'previous', status: 'processing' }
    const repeat = await holdPasteShortcut()
    mocks.session = null
    repeat()
    up(29)
    up(3675)
    up(47)
    expect(mocks.paste).not.toHaveBeenCalled()
  })

  it('cancels pending paste if the user continues typing', async () => {
    await holdPasteShortcut()
    up(47)
    down(30)
    up(30)
    up(29)
    up(3675)
    expect(mocks.paste).not.toHaveBeenCalled()
  })

  it('does not paste late when a modifier stays down for several seconds', async () => {
    await holdPasteShortcut()
    up(47)
    await vi.advanceTimersByTimeAsync(3500)
    up(29)
    up(3675)
    expect(mocks.paste).not.toHaveBeenCalled()
  })

  it('ignores recording presses while writing the previous dictation', async () => {
    await registerGlobalHotkeys()
    mocks.pasting = true
    down(3675)
    down(56)
    mocks.pasting = false
    up(56)
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('does not replace a selection translation HUD with a recording on key repeat', async () => {
    mocks.translating = true
    await registerGlobalHotkeys()
    down(3675)
    down(56)
    mocks.translating = false
    down(56)
    expect(mocks.start).not.toHaveBeenCalled()
    up(56)
    down(56)
    expect(mocks.start).toHaveBeenCalledOnce()
  })

  it('keeps Command+Option recording through extra modifiers and stops on a required release', async () => {
    await registerGlobalHotkeys()
    down(3675)
    down(56)
    await vi.advanceTimersByTimeAsync(50)
    expect(mocks.start).toHaveBeenCalledOnce()
    down(42)
    up(42)
    down(29)
    expect(mocks.stop).not.toHaveBeenCalled()
    up(3675)
    expect(mocks.stop).toHaveBeenCalledOnce()
    expect(mocks.stop).toHaveBeenCalledWith(expect.objectContaining({ source: 'hotkey-release' }))
  })

  it('keeps a bare Option hold through ordinary keys without restarting on their release', async () => {
    mocks.key = 'Alt'
    await registerGlobalHotkeys()
    down(56)
    await vi.advanceTimersByTimeAsync(50)
    down(30)
    up(30)
    await vi.advanceTimersByTimeAsync(50)
    expect(mocks.stop).not.toHaveBeenCalled()
    expect(mocks.start).toHaveBeenCalledOnce()
    up(56)
    expect(mocks.stop).toHaveBeenCalledOnce()
  })

  it('rejects extra modifiers, then starts immediately once the shortcut matches', async () => {
    await registerGlobalHotkeys()
    down(42)
    down(3675)
    down(56)
    await vi.advanceTimersByTimeAsync(100)
    expect(mocks.start).not.toHaveBeenCalled()
    up(42)
    expect(mocks.start).toHaveBeenCalledOnce()
    up(56)
    expect(mocks.stop).toHaveBeenCalledOnce()
  })

  it('consumes a busy press until a required key is released, including extra-key changes', async () => {
    mocks.session = { id: 'previous', status: 'processing' }
    await registerGlobalHotkeys()
    down(3675)
    down(56)
    await vi.advanceTimersByTimeAsync(50)
    mocks.start.mockClear()
    mocks.session = null
    down(42)
    up(42)
    down(56)
    await vi.advanceTimersByTimeAsync(100)
    expect(mocks.start).not.toHaveBeenCalled()
    up(56)
    down(56)
    await vi.advanceTimersByTimeAsync(50)
    expect(mocks.start).toHaveBeenCalledOnce()
  })
})
