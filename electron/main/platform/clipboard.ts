import { clipboard, type NativeImage } from 'electron'
import { hyprlandIntegration } from './hyprland-integration'
import { sendNativeClipboardShortcut } from './native-keyboard'

export type ClipboardSnapshot = {
  text?: string
  html?: string
  rtf?: string
  image?: NativeImage
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function captureClipboard(): ClipboardSnapshot {
  const snapshot: ClipboardSnapshot = {}
  try {
    const formats = clipboard.availableFormats()
    if (formats.includes('text/plain')) snapshot.text = clipboard.readText()
    if (formats.includes('text/html')) snapshot.html = clipboard.readHTML()
    if (formats.includes('text/rtf')) snapshot.rtf = clipboard.readRTF()
    if (formats.some((format) => format.startsWith('image/'))) {
      const image = clipboard.readImage()
      if (!image.isEmpty()) snapshot.image = image
    }
  } catch (error) {
    console.warn('[Clipboard] Failed to capture clipboard:', error)
  }
  return snapshot
}

export function restoreClipboard(snapshot: ClipboardSnapshot | null, quiet = false): void {
  if (!snapshot) return
  try {
    const data: Electron.Data = {}
    if (snapshot.text !== undefined) data.text = snapshot.text
    if (snapshot.html !== undefined) data.html = snapshot.html
    if (snapshot.rtf !== undefined) data.rtf = snapshot.rtf
    if (snapshot.image && !snapshot.image.isEmpty()) data.image = snapshot.image
    if (Object.keys(data).length === 0) {
      console.warn('[Clipboard] Restore skipped: no standard formats captured')
      return
    }
    clipboard.write(data)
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
