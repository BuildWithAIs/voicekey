import { clipboard } from 'electron'
import { randomUUID } from 'node:crypto'
import { buildTranslationSystemPrompt, OPENAI_CHAT } from '../../shared/constants'
import {
  buildDisabledReasoningPayloadFields,
  buildLLMAttributionHeaders,
} from '../../shared/llm-config'
import type { LLMRefineConfig, TranslationConfig } from '../../shared/types'
import { configManager } from '../config-manager'
import { t } from '../i18n'
import {
  AccessibilityError,
  assertAccessibility,
  assertClipboardText,
  captureClipboard,
  delay,
  restoreClipboard,
  sameClipboardText,
  sendClipboardShortcut,
} from '../platform/clipboard'
import {
  resolveValidatedLLMConnection,
  type ValidatedLLMConnection,
} from '../refine/config-resolver'
import {
  extractMessageContent,
  requestChatCompletion,
  type ChatCompletionPayload,
} from '../refine/openai-client'
import { hideOverlay, showOverlay } from '../window/overlay'

const HOTKEY_RELEASE_DELAY_MS = 150
const CLIPBOARD_WRITE_DELAY_MS = 80
const SELECTION_COPY_DELAY_MS = 150
const GUI_PASTE_SETTLE_DELAY_MS = 500
const CLIPBOARD_SENTINEL_PREFIX = 'voice-key-translation-copy-sentinel'

// A copy shortcut can return before its target responds. Remember the first
// change, then verify it survived the settling interval before using it.
async function readCopiedText(sentinel: string): Promise<string> {
  const deadline = Date.now() + SELECTION_COPY_DELAY_MS
  let text = await clipboard.readText()
  while (text === sentinel && Date.now() < deadline) {
    await delay(15)
    text = await clipboard.readText()
  }
  const remaining = deadline - Date.now()
  if (remaining > 0) await delay(remaining)
  return text
}

export class Translator {
  private readonly getRefineConfig: () => LLMRefineConfig
  private readonly getTranslationConfig: () => TranslationConfig
  private activeRequest: AbortController | null = null

  get isTranslating(): boolean {
    return this.activeRequest !== null
  }

  cancel(): void {
    this.activeRequest?.abort()
    hideOverlay()
  }

  constructor(deps: {
    getRefineConfig: () => LLMRefineConfig
    getTranslationConfig: () => TranslationConfig
  }) {
    this.getRefineConfig = deps.getRefineConfig
    this.getTranslationConfig = deps.getTranslationConfig
  }

  async translate(): Promise<void> {
    if (this.isTranslating) {
      console.warn('[Translator] Translation already in progress, skipping')
      return
    }

    this.activeRequest = new AbortController()
    const { signal } = this.activeRequest
    try {
      const translationConfig = this.getTranslationConfig()
      if (!translationConfig.enabled) {
        console.warn('[Translator] Translation is disabled, skipping')
        return
      }

      const resolved = resolveValidatedLLMConnection(this.getRefineConfig())
      if (!resolved) {
        showOverlay({ status: 'error', message: t('hud.refineConfigIncomplete') }, 2000)
        return
      }

      showOverlay({ status: 'processing', processingStage: 'translating' })
      await delay(HOTKEY_RELEASE_DELAY_MS)
      const originalText = await this.useSelection(signal)
      signal.throwIfAborted()
      if (!originalText.trim()) {
        showOverlay({ status: 'error', message: t('hud.noTextSelected') }, 2000)
        return
      }

      let translatedText: string
      try {
        translatedText = await this.requestTranslation(
          resolved,
          originalText,
          translationConfig.targetLanguage,
          signal,
        )
      } catch {
        if (signal.aborted) return
        console.error('[Translator] Translation API call failed')
        showOverlay({ status: 'error', message: t('hud.translationError') }, 3000)
        return
      }

      signal.throwIfAborted()
      if (!translatedText) {
        console.error('[Translator] Translation returned empty text')
        showOverlay({ status: 'error', message: t('hud.translationEmpty') }, 2000)
        return
      }

      console.log(`[Translator] Translation result length: ${translatedText.length}`)

      const replaced = await this.useSelection(signal, { originalText, translatedText })
      if (!replaced) {
        console.warn('[Translator] Selection changed or disappeared before paste')
        showOverlay({ status: 'error', message: t('hud.noTextSelected') }, 2000)
        return
      }

      console.log('[Translator] Translation completed successfully')
      showOverlay({ status: 'success', message: t('hud.translated') })
    } catch (error) {
      if (signal.aborted) return
      console.error('[Translator] Selection or paste failed')
      const key =
        error instanceof AccessibilityError
          ? 'errors.accessibilityRequired'
          : 'hud.translationError'
      showOverlay({ status: 'error', message: t(key) }, 3000)
    } finally {
      this.activeRequest = null
    }
  }

  // Borrow the clipboard separately for capture and replacement. Users can
  // copy and paste normally during the network request in between.
  private async useSelection(
    signal: AbortSignal,
    replacement?: { originalText: string; translatedText: string },
  ): Promise<string> {
    signal.throwIfAborted()
    assertAccessibility()
    const snapshot = await captureClipboard()
    signal.throwIfAborted()
    const sentinel = `${CLIPBOARD_SENTINEL_PREFIX}:${randomUUID()}`
    let expected = sentinel
    await clipboard.writeText(sentinel)
    try {
      await delay(CLIPBOARD_WRITE_DELAY_MS)
      await assertClipboardText(sentinel)
      signal.throwIfAborted()
      await sendClipboardShortcut('copy')
      expected = await readCopiedText(sentinel)
      await assertClipboardText(expected)
      signal.throwIfAborted()
      if (expected === sentinel) return ''
      if (!replacement) return expected
      if (!sameClipboardText(expected, replacement.originalText)) return ''

      await clipboard.writeText(replacement.translatedText)
      expected = replacement.translatedText
      await delay(CLIPBOARD_WRITE_DELAY_MS)
      await assertClipboardText(expected)
      signal.throwIfAborted()
      // Pasting is the point of no return. Remove the cancel control first.
      hideOverlay()
      await sendClipboardShortcut('paste')
      await delay(GUI_PASTE_SETTLE_DELAY_MS)
      return replacement.originalText
    } finally {
      await restoreClipboard(snapshot, true, { text: expected })
    }
  }

  private async requestTranslation(
    resolved: ValidatedLLMConnection,
    originalText: string,
    targetLanguage: string,
    signal: AbortSignal,
  ): Promise<string> {
    const payload: ChatCompletionPayload = {
      model: resolved.model,
      messages: [
        { role: 'system', content: buildTranslationSystemPrompt(targetLanguage) },
        { role: 'user', content: JSON.stringify({ selected_text: originalText }) },
      ],
      // Low-effort thinking improves difficult translations on the tested DeepSeek Flash model.
      ...(resolved.connection.provider === 'deepseek'
        ? { thinking: { type: 'enabled' }, reasoning_effort: 'low' }
        : buildDisabledReasoningPayloadFields(resolved.connection)),
    }
    const characterCount = Array.from(originalText.trim()).length
    const timeoutMs =
      characterCount <= 10 ? OPENAI_CHAT.TIMEOUT_MS : characterCount <= 30 ? 60_000 : 90_000

    console.log('[Translator] Calling LLM API for translation...')
    const response = await requestChatCompletion(
      resolved.endpoint,
      resolved.apiKey,
      payload,
      timeoutMs,
      buildLLMAttributionHeaders(resolved.connection),
      resolved.connection.provider,
      signal,
    )
    return extractMessageContent(response)
  }
}

export const translator = new Translator({
  getRefineConfig: () => configManager.getLLMRefineConfig(),
  getTranslationConfig: () => configManager.getTranslationConfig(),
})
