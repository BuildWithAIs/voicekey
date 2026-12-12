import { clipboard } from 'electron'
import { createHash } from 'node:crypto'
import {
  captureClipboard,
  delay,
  restoreClipboard,
  sendClipboardShortcut,
} from './platform/clipboard'
import { hyprlandIntegration } from './platform/hyprland-integration'
import { probeNativeKeyboard, typeWithNativeKeyboard } from './platform/native-keyboard'

export class TextInjector {
  async injectText(text: string): Promise<void> {
    const startTime = Date.now()
    if (!text || text.trim().length === 0) {
      console.warn('[TextInjector] Empty text, skipping injection')
      return
    }

    try {
      const textHash = createHash('sha256').update(text, 'utf8').digest('hex')
      console.log('[TextInjector] Text length:', text.length)
      console.log('[TextInjector] Text hash (sha256):', textHash)

      await delay(100)
      await this.typeText(text)
      console.log(`[TextInjector] Text injected in ${Date.now() - startTime}ms`)
    } catch (error) {
      console.error(
        `[TextInjector] Failed to inject text after ${Date.now() - startTime}ms:`,
        error,
      )
      throw new Error(
        `Text injection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        { cause: error },
      )
    }
  }

  async checkPermissions(): Promise<{ hasPermission: boolean; message?: string }> {
    if (process.platform !== 'darwin') return { hasPermission: true }
    try {
      await probeNativeKeyboard()
      return { hasPermission: true }
    } catch (error) {
      console.log({ error })
      return {
        hasPermission: false,
        message:
          'macOS requires Accessibility permissions. Please go to System Preferences > Security & Privacy > Privacy > Accessibility and enable Voice Key.',
      }
    }
  }

  private async typeText(text: string): Promise<void> {
    if (this.shouldPasteFromClipboard(text)) {
      await this.pasteFromClipboard(text)
      return
    }
    await typeWithNativeKeyboard(text)
  }

  private shouldPasteFromClipboard(text: string): boolean {
    return (
      process.platform === 'win32' ||
      hyprlandIntegration.isActiveSession() ||
      (process.platform === 'darwin' && /[\r\n]/u.test(text))
    )
  }

  private async pasteFromClipboard(text: string): Promise<void> {
    const snapshot = await captureClipboard()
    try {
      if (hyprlandIntegration.isActiveSession()) {
        await hyprlandIntegration.pasteClipboardText(text)
      } else {
        await clipboard.writeText(text)
        await delay(50)
        await sendClipboardShortcut('paste')
        await delay(50)
      }
    } finally {
      await restoreClipboard(snapshot)
    }
  }
}

export const textInjector = new TextInjector()
