# settings/

Settings page modules decomposed by domain:

- `primitives.tsx` - Shared settings layout primitives (`SectionCard`, `ToggleRow`, `InlineFeedback`, `Segmented`, `HealthItem`).
- `useSettingsAutoSave.ts` - Config load, dirty tracking, immediate language persistence, and debounced/unmount autosave with masked-secret refresh.
- `AsrSection.tsx` - Unified Qwen3-ASR / streaming / legacy SenseVoice ASR status polling, download/cancel/delete/open-dir lifecycle, Two-Pass status indicator, legacy model deprecation banner with one-click migration CTA, microphone enumeration/migration, and `MicrophoneTest`.
- `LlmRefineSection.tsx` - Data-driven LLM provider selector, API key reveal/masking, connection test cache, TokenDance OAuth connect, and dictation/selected-text translation toggles.
- `LinuxIntegrationSection.tsx` - Linux/Omarchy Hyprland integration status, install/repair, and removal (mounted only on Linux).
- `SettingsSidebar.tsx` - Sticky autosave status card, connection health summary, and About/Update checker.
