import { clipboard, ClipboardItem } from 'electron'
import { hyprlandIntegration } from './hyprland-integration'
import { sendNativeClipboardShortcut } from './native-keyboard'

export type ClipboardSnapshot = ClipboardItem[]

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function captureClipboard(): Promise<ClipboardSnapshot> {
  // Materialize every representation before replacing the system clipboard.
  // A failed read must stop the paste before we overwrite the original data.
  const items = await clipboard.read()
  return Promise.all(
    items.map(async (item) => {
      const entries = await Promise.all(
        item.types.map(async (type) => [type, await item.getType(type)] as const),
      )
      return new ClipboardItem(Object.fromEntries(entries))
    }),
  )
}

export async function restoreClipboard(
  snapshot: ClipboardSnapshot | null,
  quiet = false,
): Promise<void> {
  if (!snapshot) return
  try {
    if (snapshot.length === 0) clipboard.clear()
    else await clipboard.write(snapshot)
  } catch (error) {
    if (!quiet) throw error
    console.warn('[Clipboard] Failed to restore clipboard:', error)
  }
}

export async function sendClipboardShortcut(action: 'copy' | 'paste'): Promise<void> {
  if (hyprlandIntegration.isActiveSession()) {
    await hyprlandIntegration.sendClipboardShortcut(action)
    return
  }
  await sendNativeClipboardShortcut(action)
}
