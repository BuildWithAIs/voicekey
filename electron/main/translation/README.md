# Translation Module

- `translator.ts` — Core translation/polishing service: captures selected text via the platform clipboard shortcut, sends it as a JSON `selected_text` value with a language-neutral translation prompt and the shared target language, and replaces the selection via a plain-text paste (clipboard save/restore). HUD cancellation aborts the HTTP request and prevents a late response from triggering paste. Direct DeepSeek translation uses low-effort thinking for fidelity and idiomatic expression; other providers retain their reasoning-disable settings. Omarchy/Hyprland follows its universal clipboard convention (`Ctrl+C/V` for GUI apps, `Ctrl/Shift+Insert` for terminals); other platforms keep the native keyboard backend.
- `translator.test.ts` — Covers provider-specific requests, selection encoding, plain-text replacement, rich and empty clipboard restoration, intervening copies, changed selections, failed reads and cancellation during capture, requests and paste preparation.
- `translation-evaluation.json` — Synthetic live DeepSeek Flash comparison: 67 distinct cases across all ten targets and 48 additional repeated requests per variant. Records baseline/candidate settings, prompt hashes, source text, responses, mechanical checks, and evaluation limits; contains no credentials and is not loaded at runtime.

The prompt uses one API request and asks for a final native-language expression check without exposing drafts. Direct DeepSeek translation enables low-effort thinking; dictation processing keeps its existing settings. The recorded sample shows more reliable protected-content and uncertainty handling, with a modest increase in API latency. Most ordinary baseline translations were already good, and context-sensitive jargon may still sound literal; mechanical checks do not certify native fluency.

## Architecture

```
Translator.translate()
  → captureClipboard (save)
  → write copy sentinel
  → simulateCopy (Ctrl+C)
  → check selected text and restore the clipboard
  → requestChatCompletion (LLM API)
  → capture the current clipboard again
  → confirm selected text still matches original
  → atomically write translated/polished text as plain text
  → check cancellation and hide the HUD
  → simulatePaste (Ctrl+V) → replaces selection in GUI apps
  → wait for GUI paste to consume clipboard
  → restore the second snapshot if temporary text is still present
  → overlay feedback
```

## Design Decision: Direct Replacement

We use Ctrl+V to **replace** the currently-selected text rather than Esc + Backspace × N deletion. Rationale:

- In GUI applications (VS Code, Obsidian, Outlook, browsers), selecting text then pressing Ctrl+V natively replaces the selection with the clipboard content
- Character-by-character Backspace deletion was unreliable in input-box applications: Esc might not position the cursor at the end of the selection, causing Backspace to delete text _before_ the selection
- On Omarchy/Hyprland, terminal-tagged windows use `Ctrl+Insert` and `Shift+Insert`, so terminal replacement follows the compositor's existing universal clipboard model

The paste path intentionally writes only `text/plain` and waits before restoring the original clipboard. Apps such as Word, WeChat, and browser inputs may read clipboard data asynchronously; restoring rich clipboard contents too early can cause the app to paste stale HTML/RTF data instead of the translated or polished text.

Each selection check uses a temporary marker to detect a failed copy or a lost selection. The clipboard is free during the network request. On completion, failure or cancellation, each check restores its own snapshot only if the temporary text still matches. If a new copy is detected before paste, replacement stops.

## Dependencies

- `refine/openai-client.ts` — `requestChatCompletion`, `extractMessageContent`
- `shared/llm-config.ts` — provider-specific endpoint selection and reasoning-disable parameters, including Anthropic Messages and OpenRouter Haiku 5.5
- `shared/constants.ts` — `buildTranslationSystemPrompt`, language-neutral rules for idiomatic expression, source tone, uncertainty, fragments, and protected content without fixed language-pair examples; `OPENAI_CHAT`
- `window/overlay.ts` — `showOverlay`, `hideOverlay`
- `config-manager.ts` — `getLLMRefineConfig`, `getTranslationConfig`
