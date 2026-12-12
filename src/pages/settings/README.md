# settings/

Settings page modules decomposed by domain:

- `primitives.tsx` - Section headings and cards, labeled toggle rows and inline feedback.
- `useSettingsAutoSave.ts` - Config load, dirty tracking, immediate language persistence, and debounced/unmount autosave with masked-secret refresh.
- `AsrSection.tsx` - Unified Qwen3-ASR / streaming / legacy SenseVoice ASR status polling, download/cancel/delete/open-dir lifecycle, two-pass guidance, legacy model deprecation banner with one-click migration CTA, microphone enumeration/migration, and an input level test that stops when leaving the voice tab.
- `LlmRefineSection.tsx` - Provider and model fields, API key masking, connection checks, TokenDance OAuth and text processing controls with a shared translation target.
- `LinuxIntegrationSection.tsx` - Linux/Omarchy Hyprland integration status, install/repair, and removal (mounted only on Linux).
- `SystemStatus.tsx` - Feature status and version/update controls in General, available at all window widths.
