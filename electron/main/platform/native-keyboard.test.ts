import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  probeNativeKeyboard,
  sendNativeClipboardShortcut,
  typeWithNativeKeyboard,
} from './native-keyboard'

const keyboard = vi.hoisted(() => ({ typeString: vi.fn(), keyToggle: vi.fn() }))
vi.mock('@nut-tree-fork/libnut-darwin', () => ({ default: keyboard }))
vi.mock('@nut-tree-fork/libnut-linux', () => ({ default: keyboard }))
vi.mock('@nut-tree-fork/libnut-win32', () => ({ default: keyboard }))

describe('native keyboard adapter', () => {
  beforeEach(() => vi.clearAllMocks())

  it('probes the binding without generating any input', async () => {
    await probeNativeKeyboard()
    expect(keyboard.typeString).not.toHaveBeenCalled()
    expect(keyboard.keyToggle).not.toHaveBeenCalled()
  })

  it('preserves Unicode code points and spaces', async () => {
    await typeWithNativeKeyboard('A 中🎤')
    expect(keyboard.typeString.mock.calls).toEqual([['A'], [' '], ['中'], ['🎤']])
  })

  it.each(['copy', 'paste'] as const)('presses and releases the %s shortcut', async (action) => {
    await sendNativeClipboardShortcut(action)
    const modifier = process.platform === 'darwin' ? 'cmd' : 'control'
    const key = action === 'copy' ? 'c' : 'v'
    expect(keyboard.keyToggle.mock.calls).toEqual([
      [key, 'down', [modifier]],
      [key, 'up', [modifier]],
    ])
  })
})
