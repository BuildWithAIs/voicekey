import { clipboard, ClipboardItem, systemPreferences } from 'electron'
import { hyprlandIntegration } from './hyprland-integration'
import { sendNativeClipboardShortcut } from './native-keyboard'

export type ClipboardSnapshot = ClipboardItem[]

export class AccessibilityError extends Error {
  constructor() {
    super('Accessibility permission required')
    this.name = 'AccessibilityError'
  }
}

export function assertAccessibility(): void {
  if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)) {
    throw new AccessibilityError()
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function sameClipboardText(left: string, right: string): boolean {
  return left.replace(/\r\n?/g, '\n') === right.replace(/\r\n?/g, '\n')
}

export async function assertClipboardText(expected: string): Promise<void> {
  if (!sameClipboardText(await clipboard.readText(), expected)) {
    throw new Error('Clipboard changed')
  }
}

export async function captureClipboard(): Promise<ClipboardSnapshot> {
  // Materialize every representation before replacing the system clipboard.
  // A failed read must stop the paste before we overwrite the original data.
  const initialText = await clipboard.readText()
  const items = await clipboard.read()
  const snapshot = await Promise.all(
    items.map(async (item) => {
      const entries = await Promise.all(
        item.types.map(async (type) => [type, await item.getType(type)] as const),
      )
      return new ClipboardItem(Object.fromEntries(entries))
    }),
  )
  // Fetching images and rich text can take long enough for another copy.
  await assertClipboardText(initialText)
  return snapshot
}

export async function restoreClipboard(
  snapshot: ClipboardSnapshot | null,
  quiet = false,
  guard?: { text: string; allowEmpty?: boolean },
): Promise<void> {
  if (!snapshot) return
  try {
    if (guard) {
      const current = await clipboard.readText()
      // wl-copy exits after paste and may have already cleared its selection.
      // A new image or file can also read as empty text, but still has items.
      if (!sameClipboardText(current, guard.text)) {
        if (current || !guard.allowEmpty || (await clipboard.read()).length !== 0) return
      }
    }
    if (snapshot.length === 0) clipboard.clear()
    else await clipboard.write(snapshot)
  } catch (error) {
    if (!quiet) throw error
    console.warn('[Clipboard] Failed to restore clipboard')
  }
}

export async function sendClipboardShortcut(action: 'copy' | 'paste'): Promise<void> {
  assertAccessibility()
  if (hyprlandIntegration.isActiveSession()) {
    await hyprlandIntegration.sendClipboardShortcut(action)
    return
  }
  await sendNativeClipboardShortcut(action)
}
