import { setTimeout as delay } from 'node:timers/promises'

// Keep native modules out of Wayland sessions. Only the platform binding is needed
// for typing and clipboard shortcuts, without the image processing stack of nut-js.
async function loadKeyboard() {
  if (process.platform === 'darwin') return (await import('@nut-tree-fork/libnut-darwin')).default
  if (process.platform === 'win32') return (await import('@nut-tree-fork/libnut-win32')).default
  return (await import('@nut-tree-fork/libnut-linux')).default
}

export async function typeWithNativeKeyboard(text: string): Promise<void> {
  const keyboard = await loadKeyboard()
  // Preserve per-code-point entry and yield between characters as nut-js did.
  for (const character of text) {
    await delay(0)
    keyboard.typeString(character)
  }
}

export async function sendNativeClipboardShortcut(action: 'copy' | 'paste'): Promise<void> {
  const keyboard = await loadKeyboard()
  const modifiers = [process.platform === 'darwin' ? 'cmd' : 'control']
  const key = action === 'copy' ? 'c' : 'v'
  keyboard.keyToggle(key, 'down', modifiers)
  await delay(0)
  keyboard.keyToggle(key, 'up', modifiers)
}

export async function probeNativeKeyboard(): Promise<void> {
  await loadKeyboard()
}
