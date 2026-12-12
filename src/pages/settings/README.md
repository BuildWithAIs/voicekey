# settings/

Settings page modules decomposed by domain:

- `primitives.tsx` - Section headings and cards, labeled toggle rows and inline feedback.
- `useSettingsAutoSave.ts` - Config load, dirty tracking, immediate language persistence, and debounced/unmount autosave with masked-secret refresh.
  Saves microphone, gain and recognition changes independently so an edit cannot undo first-model activation.
- `AsrSection.tsx` - Unified Qwen3-ASR / streaming / legacy SenseVoice ASR status polling, download/cancel/delete/open-dir lifecycle, two-pass guidance, legacy model deprecation banner with one-click migration CTA, microphone enumeration/migration, and an input level test that stops when leaving the voice tab.
  After the first model downloads, polling also picks up the mode enabled by main if the user has navigated away and back.
- `LlmRefineSection.tsx` - Provider and model fields, API key masking, connection checks, TokenDance OAuth and text processing controls with a shared translation target.
- `LinuxIntegrationSection.tsx` - Linux/Omarchy Hyprland integration status, install/repair, and removal (hidden for X11 sessions that need no setup).
- `SystemStatus.tsx` - Version, update controls and log access in General.
