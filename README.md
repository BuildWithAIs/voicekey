<div align="center">
  <a href="https://github.com/BuildWithAIs/voicekey">
    <img src="imgs/logo.png" alt="Voice Key logo" width="96" height="96">
  </a>

  <h1>Voice Key</h1>

  <p><strong>Privacy-first push-to-talk voice input for Windows, macOS, and Linux.</strong></p>

  <p>
    Hold a hotkey, speak, and release. Voice Key transcribes on your device, optionally cleans up
    the text with your own LLM provider, and inserts the result into the focused application.
  </p>

  <p>
    <a href="README.zh-CN.md">简体中文</a>
    · <a href="https://voicekey.buildwithais.com/">Website</a>
    · <a href="https://github.com/BuildWithAIs/voicekey/releases/latest">Download</a>
    · <a href="https://github.com/BuildWithAIs/voicekey/issues">Issues</a>
  </p>

  <p>
    <a href="https://github.com/BuildWithAIs/voicekey/actions/workflows/ci.yml"><img src="https://github.com/BuildWithAIs/voicekey/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
    <a href="https://github.com/BuildWithAIs/voicekey/releases/latest"><img src="https://img.shields.io/github/v/release/BuildWithAIs/voicekey" alt="Latest release"></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/BuildWithAIs/voicekey" alt="MIT license"></a>
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-2f363d" alt="Supported platforms">
  </p>
</div>

> [!NOTE]
> Voice Key is under active development. Current release builds are not code-signed, so Windows
> SmartScreen or macOS Gatekeeper may show a warning during installation.

## Why Voice Key

Voice Key turns speech into text without changing the way you work. It stays in the background,
starts recording only while you hold the push-to-talk key, and pastes the final text wherever your
cursor is active.

- **Local-first transcription** — raw audio is processed on your device with downloadable ONNX
  models; no ASR API key is required.
- **Local models** — use Qwen3 for recognition on release or X-ASR for live Chinese and English
  text. With both installed, Qwen3 runs a second pass after live dictation.
- **Personal dictionary** — use names and terms as hints for Qwen3, X-ASR and optional cloud editing.
- **Optional text cleanup** — connect OpenAI, Anthropic, DeepSeek, TokenDance or OpenRouter.
- **Translation in place** — translate selected text and replace it in the current application with
  a dedicated shortcut.
- **Desktop-native workflow** — configurable global hotkeys, microphone selection, a status HUD,
  launch-at-login support, update checks, and focused-app text injection.
- **Local history** — search, copy, inspect, and delete transcripts; records stay on the device
  indefinitely until you delete them. The achievement dashboard shows lifetime totals, milestones,
  and daily trends with previous-period comparisons.
- **English and Chinese interface** — switch the application language from Settings.

## How it works

```text
Hold the PTT hotkey
        ↓
Capture microphone audio
        ↓
Run local speech recognition
        ↓
Optionally refine or translate the final text with your LLM provider
        ↓
Insert the result into the focused application and save local history
```

The Electron main process owns microphone sessions, model files, hotkeys, credentials, history,
updates, and text injection. Speech recognition runs in worker threads so model inference does not
block the application UI.

### Recognition modes

| Mode                  | Local model          | Experience                                                                 | Approximate download |
| --------------------- | -------------------- | -------------------------------------------------------------------------- | -------------------- |
| **High accuracy**     | Qwen3-ASR-0.6B int8  | Transcribes on release and handles mixed Chinese and English               | 941 MiB              |
| **Live preview**      | X-ASR 480 ms         | Shows partial Chinese and English text with punctuation and English casing | 586 MiB              |
| **Standard (legacy)** | SenseVoiceSmall int8 | Detects Mandarin, English, Cantonese, Japanese and Korean                  | 229 MiB              |

High accuracy and the second pass require Voice Key v0.4.0 or later. Download Qwen3 in
**Settings → Voice input**. You can install several models and select one mode at a time.

Voice Key checks model sizes and SHA-256 hashes and keeps the files in the local app data directory.
For Qwen3 and X-ASR downloads, it reads a country code to prioritize download sources without
storing or logging the public IP. Users in mainland China get hf-mirror.com or ModelScope first.
Other known locations get Hugging Face first. If the first source fails, the app tries the other.

Manage names and terms from the dictionary in the sidebar. Standard can use them during cloud
editing. Adding terms leaves your cloud settings unchanged.

## Installation

Download the latest build from
[GitHub Releases](https://github.com/BuildWithAIs/voicekey/releases/latest).

| Platform                    | Package                         | Notes                                                  |
| --------------------------- | ------------------------------- | ------------------------------------------------------ |
| Windows x64                 | Installer (`.exe`)              | SmartScreen may warn because the package is unsigned.  |
| macOS Intel / Apple silicon | Disk image (`.dmg`)             | Microphone and Accessibility permissions are required. |
| Linux x86_64                | AppImage                        | Recommended for general Linux X11 distributions.       |
| Omarchy / Arch Linux x86_64 | pacman package (`.pkg.tar.zst`) | Includes a managed Hyprland integration workflow.      |

### First run

1. Open **Settings** and select a microphone.
2. Download a local recognition model in **Voice input**. The first model activates automatically.
3. Optionally configure an LLM provider for transcript cleanup and translation.
4. Focus any text field, hold the push-to-talk hotkey, speak, and release to insert the result.

The default push-to-talk shortcut is `Control+Shift+Space` on Windows and Linux, and `Option`
(`Alt`) on macOS. All shortcuts can be changed in Settings.

If text missed the intended field, click inside it and use **Paste last dictation** from the
tray or menu bar. Press and release `Control+Command+V` on macOS or `Alt+Shift+Z` on Windows
and Linux to do the same thing. This inserts the latest entry in local History without another
model request or a duplicate entry. Change or clear the binding in **Settings → Shortcuts**.
For an existing Hyprland installation, update the managed bindings in Settings.

If dictation translation fails, the original is saved to History and the field is left alone.
If only cleanup fails, Voice Key inserts the original and shows a notice.

### Windows

If SmartScreen appears, select **More info**, verify that the package came from this repository's
Releases page, and then select **Run anyway**.

### macOS

The application needs:

- **Microphone** access to record speech.
- **Accessibility** access to monitor the push-to-talk shortcut and insert text into other apps.

If macOS reports that the unsigned application is damaged, move it to `/Applications` and run:

```bash
xattr -cr "/Applications/Voice Key.app"
```

Then enable Voice Key under **System Settings → Privacy & Security → Accessibility**.

### Linux and Omarchy

For a general x86_64 Linux distribution, make the downloaded AppImage executable and launch it:

```bash
chmod +x "/path/to/Voice Key-Linux.AppImage"
"/path/to/Voice Key-Linux.AppImage"
```

Some recent distributions do not include FUSE 2 by default. If the AppImage reports a missing
`libfuse.so.2`, install your distribution's `fuse2` or `libfuse2` package, or use AppImage's
extract-and-run mode:

```bash
APPIMAGE_EXTRACT_AND_RUN=1 "/path/to/Voice Key-Linux.AppImage"
```

For Omarchy or Arch Linux, install the downloaded package:

```bash
sudo pacman -U "/path/to/voice-key-package.pkg.tar.zst"
```

On Omarchy/Hyprland, open **Settings → Shortcuts → Linux & Omarchy Integration** and select
**Install integration**. Voice Key manages only a marked block in
`~/.config/hypr/bindings.lua`, checks for shortcut conflicts, keeps a backup, reloads Hyprland,
and rolls back the change if validation fails.

During text injection, the integration exposes temporary clipboard text through
`wl-copy --sensitive` and sends the paste shortcut with the `wtype` Wayland virtual keyboard. The
pacman package declares both tools as dependencies.

Linux X11 uses the standard global-keyboard and text-injection backend. Other Wayland compositors
do not yet provide complete push-to-talk press/release support; use an X11 session if you are not
running the supported Hyprland integration path.

## Privacy and data flow

All speech models process microphone audio locally.

- **Refinement and dictation translation** send the final transcript and dictionary terms to
  your provider. Connection tests use a sample message with dictionary terms.
- **Selection translation** sends the selected text without the dictionary and replaces the selection.
- **History and model files** remain in the application's local user-data directory.
- **API keys** are managed by the Electron main process and are excluded from application logs.

If you need a fully offline workflow, leave transcript cleanup and translation disabled.

## Build from source

### Prerequisites

- [Node.js 26 LTS](https://nodejs.org/) + npm 12
- Platform build tools required by Electron's native dependencies

### Development

```bash
git clone https://github.com/BuildWithAIs/voicekey.git
cd voicekey
npm ci
npm run dev
```

Useful commands:

```bash
npm run quality       # lint, formatting, type checks, and tests
npm run type-check    # TypeScript only
npm test              # unit tests
npm run build         # production build and platform package
```

The type check runs TypeScript 7 explicitly. ESLint and other integrations that use the
JavaScript compiler API resolve the TypeScript 6 compatibility package. Run `npm run type-check`
to avoid ambiguity between the two `tsc` executables.

Packaged artifacts are written to `release/<version>/`. The marketing website is an independent
Astro project under `website/` and is deployed with Cloudflare Workers Static Assets; use the
`website:*` npm scripts to work on it.

## Project structure

```text
electron/
  main/       Electron lifecycle, audio, ASR, hotkeys, LLM workflows, history, and injection
  preload/    Typed contextBridge API exposed to renderer windows
  shared/     Cross-process types, constants, model metadata, and localization
src/
  components/ React UI, recorder bridge, HUD, charts, and reusable primitives
  pages/      Home, Settings, and History screens
website/      Astro marketing site deployed with Cloudflare Workers Static Assets
public/       Runtime assets used by the desktop renderer
build/        Installer icons and packaging resources
```

Directory-level README files provide a more detailed ownership map. Start with
[`electron/README.md`](electron/README.md) and [`src/README.md`](src/README.md) when tracing a
runtime or UI change.

## Contributing

Contributions are welcome. Before opening a pull request:

1. Search [existing issues](https://github.com/BuildWithAIs/voicekey/issues) or open a focused issue
   for a bug or proposal.
2. Keep privileged operations in the Electron main process and validate renderer-provided IPC
   payloads.
3. Update the relevant directory README when behavior or module ownership changes materially.
4. Run `npm run quality` and include the platforms or runtime paths you verified in the PR.
5. Use a [Conventional Commits](https://www.conventionalcommits.org/) style commit message.

Please do not include API keys, transcript contents, or raw recordings in issues or logs.

## License

Voice Key is available under the [MIT License](LICENSE).
