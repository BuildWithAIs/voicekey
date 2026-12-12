# Platform adapters

- `clipboard.ts` — Checks macOS Accessibility trust without prompting, dispatches platform copy/paste
  shortcuts and snapshots all available clipboard formats. Dictation and translation check for
  changed text before paste and restore, tolerating platform line endings. Hyprland also restores
  after the temporary `wl-copy` provider leaves an empty clipboard. Identical plain text cannot
  distinguish two copies, and system clipboard operations across apps are not atomic.
- `linux-environment.ts` — Detects Linux display sessions and resolves Hyprland sockets and XDG
  config paths without trusting renderer input.
- `hyprland-hotkeys.ts` — Converts Voice Key accelerators into managed Hyprland Lua bindings, including paste on release,
  and provides pure helpers for updating the managed block.
- `hyprland-integration.ts` — Owns Omarchy/Hyprland socket2 events, reversible user binding
  installation, config validation, and `wl-copy` + `wtype` clipboard injection that preserves
  Omarchy's regular-window versus terminal semantics without depending on Electron's Wayland
  clipboard ownership or Hyprland key-name resolution.
- `linux-auto-launch.ts` — Manages the packaged app's XDG autostart desktop entry.
- `native-keyboard.ts` — Lazily loads the corresponding `libnut` binding for Windows, macOS, and Linux X11 so Wayland
  sessions do not initialize an incompatible native keyboard backend.
- `native-keyboard.test.ts` — Verifies Unicode typing, probe behavior and copy/paste key pairs with mocked platform bindings.

Privileged platform operations stay in the Electron main process. Renderer access is limited to
the explicit Linux integration IPC methods exposed to the settings window.
