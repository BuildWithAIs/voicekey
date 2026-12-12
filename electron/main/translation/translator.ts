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
  captureClipboard,
  delay,
  restoreClipboard,
  sendClipboardShortcut,
  type ClipboardSnapshot,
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
import { showOverlay } from '../window/overlay'

const HOTKEY_RELEASE_DELAY_MS = 150
const CLIPBOARD_WRITE_DELAY_MS = 80
const SELECTION_COPY_DELAY_MS = 150
const GUI_PASTE_SETTLE_DELAY_MS = 500
const CLIPBOARD_SENTINEL_PREFIX = 'voice-key-translation-copy-sentinel'

export class Translator {
  private readonly getRefineConfig: () => LLMRefineConfig
  private readonly getTranslationConfig: () => TranslationConfig
  private isTranslating = false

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

    this.isTranslating = true
    let activeSnapshot: ClipboardSnapshot | null = null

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

      const capture = await this.captureSelectedText()
      if (!capture) return
      activeSnapshot = capture.snapshot

      let translatedText: string
      try {
        translatedText = await this.requestTranslation(
          resolved,
          capture.originalText,
          translationConfig.targetLanguage,
        )
      } catch {
        console.error('[Translator] Translation API call failed')
        showOverlay({ status: 'error', message: t('hud.translationError') }, 3000)
        return
      }

      if (!translatedText) {
        console.error('[Translator] Translation returned empty text')
        showOverlay({ status: 'error', message: t('hud.translationEmpty') }, 2000)
        return
      }

      console.log(`[Translator] Translation result length: ${translatedText.length}`)

      if (!(await this.confirmSelectionStillMatches(capture.originalText))) {
        console.warn('[Translator] Selection changed or disappeared before paste')
        showOverlay({ status: 'error', message: t('hud.noTextSelected') }, 2000)
        return
      }

      await this.replaceSelectionWithPlainText(translatedText)
      console.log('[Translator] Translation completed successfully')
      showOverlay({ status: 'success', message: 'Translated' }, 800)
    } catch (error) {
      console.error('[Translator] Unexpected translation failure:', error)
      showOverlay({ status: 'error', message: t('hud.translationError') }, 3000)
    } finally {
      await restoreClipboard(activeSnapshot, true)
      this.isTranslating = false
    }
  }

  private async captureSelectedText(): Promise<{
    originalText: string
    snapshot: ClipboardSnapshot
  } | null> {
    showOverlay({ status: 'processing', processingStage: 'translating' })
    const snapshot = await captureClipboard()

    try {
      await delay(HOTKEY_RELEASE_DELAY_MS)
      const sentinel = await this.writeClipboardSentinel()
      await delay(CLIPBOARD_WRITE_DELAY_MS)
      await sendClipboardShortcut('copy')
      await delay(SELECTION_COPY_DELAY_MS)

      const originalText = await clipboard.readText()
      if (originalText === sentinel || !originalText || originalText.trim().length === 0) {
        console.warn('[Translator] No text selected')
        showOverlay({ status: 'error', message: t('hud.noTextSelected') }, 2000)
        await restoreClipboard(snapshot, true)
        return null
      }

      console.log(`[Translator] Selected text length: ${originalText.length}`)
      return { originalText, snapshot }
    } catch (error) {
      await restoreClipboard(snapshot, true)
      throw error
    }
  }

  private async requestTranslation(
    resolved: ValidatedLLMConnection,
    originalText: string,
    targetLanguage: string,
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
    )
    return extractMessageContent(response)
  }

  private async confirmSelectionStillMatches(expectedText: string): Promise<boolean> {
    const sentinel = await this.writeClipboardSentinel()
    await delay(CLIPBOARD_WRITE_DELAY_MS)
    await sendClipboardShortcut('copy')
    await delay(SELECTION_COPY_DELAY_MS)

    const currentText = await clipboard.readText()
    if (currentText === sentinel) return false
    return currentText.replace(/\r\n?/g, '\n') === expectedText.replace(/\r\n?/g, '\n')
  }

  private async replaceSelectionWithPlainText(translatedText: string): Promise<void> {
    await clipboard.writeText(translatedText)
    await delay(CLIPBOARD_WRITE_DELAY_MS)
    await sendClipboardShortcut('paste')
    await delay(GUI_PASTE_SETTLE_DELAY_MS)
  }

  private async writeClipboardSentinel(): Promise<string> {
    const sentinel = `${CLIPBOARD_SENTINEL_PREFIX}:${randomUUID()}`
    await clipboard.writeText(sentinel)
    return sentinel
  }
}

export const translator = new Translator({
  getRefineConfig: () => configManager.getLLMRefineConfig(),
  getTranslationConfig: () => configManager.getTranslationConfig(),
})
