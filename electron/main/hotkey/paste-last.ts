import { isSessionBusy } from '../audio'
import { historyManager } from '../history-manager'
import { t } from '../i18n'
import { AccessibilityError, textInjector } from '../text-injector'
import { translator } from '../translation/translator'
import { hideOverlay, showErrorAndHide, showOverlay } from '../window/overlay'

let pasting = false

export function isPastingLast(): boolean {
  return pasting
}

export function canPasteLast(): boolean {
  return !pasting && !isSessionBusy() && !translator.isTranslating
}

export async function pasteLastDictation(): Promise<void> {
  if (!canPasteLast()) return

  // Read on demand so deletion and clearing take effect immediately. Never
  // keep a second copy of the transcript or add to the user's statistics.
  let text: string | undefined
  try {
    text = historyManager.getLatestText()
  } catch {
    showErrorAndHide(t('history.loadFailed'))
    return
  }
  if (!text?.trim()) {
    showErrorAndHide(t('hud.noLastDictation'), 2000)
    return
  }

  pasting = true
  try {
    hideOverlay()
    await textInjector.injectText(text)
    showOverlay({ status: 'success', transcript: text })
  } catch (error) {
    showErrorAndHide(
      t(error instanceof AccessibilityError ? 'errors.accessibilityRequired' : 'hud.pasteFailed'),
    )
  } finally {
    pasting = false
  }
}
