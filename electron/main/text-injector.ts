import { clipboard } from 'electron'
import { t } from './i18n'
import {
  AccessibilityError,
  assertAccessibility,
  assertClipboardText,
  captureClipboard,
  delay,
  restoreClipboard,
  sendClipboardShortcut,
} from './platform/clipboard'
import { hyprlandIntegration } from './platform/hyprland-integration'
import { probeNativeKeyboard, typeWithNativeKeyboard } from './platform/native-keyboard'

export { AccessibilityError }

export class TextInjector {
  async injectText(text: string): Promise<void> {
    const startTime = Date.now()
    if (!text || text.trim().length === 0) {
      console.warn('[TextInjector] Empty text, skipping injection')
      return
    }

    try {
      console.log('[TextInjector] Text length:', text.length)
      await delay(100)
      assertAccessibility()
      await this.typeText(text)
      console.log(`[TextInjector] Text injected in ${Date.now() - startTime}ms`)
    } catch (error) {
      if (error instanceof AccessibilityError) throw error
      console.error(`[TextInjector] Failed to inject text after ${Date.now() - startTime}ms`)
      throw new Error('Text injection failed', { cause: error })
    }
  }

  async checkPermissions(): Promise<{ hasPermission: boolean; message?: string }> {
    if (process.platform !== 'darwin') return { hasPermission: true }
    try {
      assertAccessibility()
      await probeNativeKeyboard()
      return { hasPermission: true }
    } catch (error) {
      return {
        hasPermission: false,
        message: t(
          error instanceof AccessibilityError ? 'errors.accessibilityRequired' : 'errors.internal',
        ),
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
    const hyprland = hyprlandIntegration.isActiveSession()
    const snapshot = await captureClipboard()
    try {
      if (hyprland) {
        await hyprlandIntegration.pasteClipboardText(text)
      } else {
        await clipboard.writeText(text)
        await delay(50)
        await assertClipboardText(text)
        await sendClipboardShortcut('paste')
        await delay(50)
      }
    } finally {
      // A restore failure does not mean the paste failed. Reporting it as
      // an insertion error could lead the user to insert the same text twice.
      await restoreClipboard(snapshot, true, { text, allowEmpty: hyprland })
    }
  }
}

export const textInjector = new TextInjector()
