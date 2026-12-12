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
import { hideOverlay, showOverlay } from '../window/overlay'

const HOTKEY_RELEASE_DELAY_MS = 150
const CLIPBOARD_WRITE_DELAY_MS = 80
const SELECTION_COPY_DELAY_MS = 150
const GUI_PASTE_SETTLE_DELAY_MS = 500
const CLIPBOARD_SENTINEL_PREFIX = 'voice-key-translation-copy-sentinel'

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

      showOverlay({ status: 'processing', processingStage: 'translating' })
      activeSnapshot = await captureClipboard()
      await delay(HOTKEY_RELEASE_DELAY_MS)
      const originalText = await this.readSelection(signal)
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

      const currentText = await this.readSelection(signal)
      if (currentText.replace(/\r\n?/g, '\n') !== originalText.replace(/\r\n?/g, '\n')) {
        console.warn('[Translator] Selection changed or disappeared before paste')
        showOverlay({ status: 'error', message: t('hud.noTextSelected') }, 2000)
        return
      }

      await clipboard.writeText(translatedText)
      await delay(CLIPBOARD_WRITE_DELAY_MS)
      signal.throwIfAborted()
      // Pasting is the point of no return. Remove the cancel control first.
      hideOverlay()
      await sendClipboardShortcut('paste')
      await delay(GUI_PASTE_SETTLE_DELAY_MS)
      console.log('[Translator] Translation completed successfully')
      showOverlay({ status: 'success', message: t('hud.translated') }, 800)
    } catch (error) {
      if (signal.aborted) return
      console.error('[Translator] Unexpected translation failure:', error)
      showOverlay({ status: 'error', message: t('hud.translationError') }, 3000)
    } finally {
      await restoreClipboard(activeSnapshot, true)
      this.activeRequest = null
    }
  }

  private async readSelection(signal: AbortSignal): Promise<string> {
    signal.throwIfAborted()
    const sentinel = `${CLIPBOARD_SENTINEL_PREFIX}:${randomUUID()}`
    await clipboard.writeText(sentinel)
    await delay(CLIPBOARD_WRITE_DELAY_MS)
    signal.throwIfAborted()
    await sendClipboardShortcut('copy')
    await delay(SELECTION_COPY_DELAY_MS)
    const text = await clipboard.readText()
    signal.throwIfAborted()
    return text === sentinel ? '' : text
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
