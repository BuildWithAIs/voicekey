import { recognition, release, repository } from '../content'

export function GET() {
  const { versionNote, models } = recognition('en')
  const body = `# Voice Key

> Free, MIT-licensed desktop dictation for Windows, macOS and Linux. Hold Option on macOS or Ctrl + Shift + Space on Windows and Linux, speak for up to five minutes and release to insert text into the focused application. Shortcuts are customizable.

## Local recognition

${versionNote}

${models.map((m) => `- ${m.title} (${m.model}, ${m.size}) — ${m.description}`).join('\n')}

Download and select one model to get started. Multiple models can stay installed. High accuracy and Live preview can use personal dictionary terms locally. The legacy Standard model relies on optional text processing for dictionary corrections.

## Data and costs

Speech recognition needs no ASR API key and does not upload microphone audio. For offline dictation, download a model first and disable cloud features. History stays local until deleted. Model downloads, provider connections, update checks and glossary refreshes can use the network.

Optional refinement and dictation translation send the final transcript and dictionary terms to the configured provider. Connection tests include dictionary terms. Selection translation sends the selection without the dictionary and replaces it using the clipboard. Provider fees and data policies apply.

## Installation

Windows and macOS builds are unsigned. macOS needs Microphone and Accessibility permissions. Linux supports X11 and a dedicated Omarchy / Hyprland integration. Other Wayland environments lack full shortcut support.

## Documentation

- [Getting started](https://voicekey.buildwithais.com/guide.md)
- [Privacy and data](https://voicekey.buildwithais.com/privacy.md)
- [中文使用指南](https://voicekey.buildwithais.com/zh/guide.md)
- [中文隐私说明](https://voicekey.buildwithais.com/zh/privacy.md)
- [Source](${repository})
- [Latest release and available installers](${release})
- [Issues](${repository}/issues)
`
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
