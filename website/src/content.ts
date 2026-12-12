export type Language = 'en' | 'zh'
export const repository = 'https://github.com/BuildWithAIs/voicekey'
export const release = `${repository}/releases/latest`
export const platforms = [
  { id: 'macos', name: 'macOS', package: 'Apple silicon / Intel · .dmg' },
  { id: 'windows', name: 'Windows', package: 'x64 · .exe' },
  { id: 'linux', name: 'Linux', package: 'x86_64 · AppImage / pacman' },
]

export function recognition(lang: Language) {
  const t = (cn: string, en: string) => (lang === 'zh' ? cn : en)
  return {
    versionNote: t(
      '高精度识别和实时校对已加入主分支。v0.3.5 安装包提供标准识别和实时识别，不含 Qwen3。',
      'High accuracy and the second pass are on the main branch. The v0.3.5 installers include Standard and Live preview, without Qwen3.',
    ),
    models: [
      {
        title: t('高精度识别', 'High accuracy'),
        model: 'Qwen3-ASR-0.6B int8',
        size: '941 MiB',
        description: t(
          '松开快捷键后在本机转写，适合中英混说。识别时会参考词典里的人名和术语。',
          'Transcribes on release. A good fit for mixed Chinese and English, with hints from your dictionary.',
        ),
      },
      {
        title: t('实时识别', 'Live preview'),
        model: 'X-ASR 480 ms',
        size: '586 MiB',
        description: t(
          '边说边看中英文草稿。若同时装好了 Qwen3，松开后会自动在本机再识别一遍。',
          'See Chinese or English text as you speak. With Qwen3 installed, a second local pass runs on release.',
        ),
      },
      {
        title: t('标准识别（旧版）', 'Standard (legacy)'),
        model: 'SenseVoiceSmall int8',
        size: '229 MiB',
        description: t(
          '占用空间较少，松开后识别普通话、英语、粤语、日语和韩语。',
          'A smaller download for Mandarin, English, Cantonese, Japanese and Korean. Transcribes on release.',
        ),
      },
    ],
  }
}

export interface SiteDocument {
  path: 'guide' | 'privacy'
  lang: Language
  title: string
  description: string
  sections: [id: string, title: string, text: string][]
}

function guide(lang: Language): SiteDocument {
  const t = (cn: string, en: string) => (lang === 'zh' ? cn : en)
  return {
    path: 'guide',
    lang,
    title: t('开始使用 Voice Key', 'Get started with Voice Key'),
    description: t(
      '安装桌面应用，下载一个语音模型，就可以在常用应用里按住快捷键说话了。',
      'Install the desktop app, download a speech model and try dictating into a text field.',
    ),
    sections: [
      [
        'install',
        t('下载安装包', 'Download the app'),
        t(
          '从 GitHub Releases 选择适合你的系统和芯片的文件。Windows 和 macOS 安装包尚未签名，系统可能显示安全提示。打开前请核对下载来源。',
          'Choose the file for your operating system and processor on GitHub Releases. Windows and macOS builds are unsigned and may trigger a warning. Check the source before opening the file.',
        ),
      ],
      [
        'macos',
        'macOS',
        t(
          'Apple 芯片选 arm64，Intel 芯片选 x64。打开 .dmg，把 Voice Key 拖到「应用程序」。在「系统设置 → 隐私与安全性」中允许使用麦克风和辅助功能，后者用于监听快捷键和输入文字。',
          'Choose arm64 for Apple silicon or x64 for Intel. Open the .dmg and drag Voice Key into Applications. In System Settings → Privacy & Security, allow Microphone and Accessibility access. Accessibility enables global shortcuts and text insertion.',
        ),
      ],
      [
        'windows',
        'Windows',
        t(
          '下载 x64 的 Setup.exe 安装程序，按提示完成安装。首次使用时请确保系统允许桌面应用访问麦克风。',
          'Run the x64 Setup.exe installer and follow the prompts. Check that Windows allows desktop apps to access your microphone.',
        ),
      ],
      [
        'linux',
        'Linux',
        t(
          'X11 用户可下载 x86_64 AppImage，赋予执行权限后启动，部分发行版需要 FUSE 2。Arch 或 Omarchy 可安装 pacman 包（.pkg.tar.zst）。使用 Omarchy / Hyprland 时，在「设置 → 快捷键 → Linux 与 Omarchy 集成」中安装集成。其他 Wayland 环境暂不完整支持按下和松开快捷键。',
          'On X11, make the x86_64 AppImage executable and launch it. Some distributions require FUSE 2. Arch and Omarchy users can install the pacman package (.pkg.tar.zst). On Omarchy / Hyprland, install the integration in Settings → Shortcuts → Linux & Omarchy Integration. Other Wayland compositors lack full press-and-release support.',
        ),
      ],
      [
        'models',
        t('选择麦克风和模型', 'Choose a microphone and model'),
        t(
          '打开「设置 → 语音输入」，选择麦克风并测试音量。下载一个模型，确认已选中。可同时安装多个模型，每次只需选择一种输入方式。高精度和实时识别建议使用 6 核 CPU 和 16 GB 内存。',
          'Open Settings → Voice input, choose a microphone and test the level. Download a model and make sure it is selected. You can install several models and select one mode at a time. For High accuracy and Live preview, we recommend 6 CPU cores and 16 GB of memory.',
        ),
      ],
      [
        'dictate',
        t('试着说一句话', 'Try your first dictation'),
        t(
          '把光标放在输入框里。按住 Option（macOS）或 Ctrl + Shift + Space（Windows 和 Linux）说话，松开后文字会写入光标处。单次最长 5 分钟。点浮窗的 × 可以取消本次听写，在「设置 → 快捷键」中可以更改按键。',
          'Place the cursor in a text field. Hold Option on macOS or Ctrl + Shift + Space on Windows and Linux while speaking. Release to insert the text. Each recording can last up to five minutes. Click × on the overlay to cancel. Change the keys in Settings → Shortcuts.',
        ),
      ],
      [
        'dictionary',
        t('添加常用词', 'Add names and terms'),
        t(
          '在「用户词典」添加人名、缩写和项目名。高精度和实时识别会在本机参考可用词条，命中率取决于语境。旧版标准识别只在开启云端润色或语音翻译后使用词典。添加词条不会自动开启云端处理。',
          'Add names, abbreviations and project terms to the dictionary. High accuracy and Live preview use eligible terms as local hints. Results depend on context. Standard uses them only during optional cloud processing. Adding a term does not enable cloud features.',
        ),
      ],
      [
        'writing',
        t('按需开启润色和翻译', 'Optional writing tools'),
        t(
          '在「设置 → 润色与翻译」连接 DeepSeek、TokenDance、OpenAI、Anthropic 或 OpenRouter。润色可整理口头重复和断句。语音翻译可独立开启，会先整理再翻译。开启「翻译选中文本」后，选中文字并按 ⌘ + Shift + T（macOS）或 Ctrl + Shift + T（Windows 和 Linux），即可用译文替换选区。两种翻译共用目标语言。服务商会收到相关文本，并可能收费。',
          'In Settings → Writing & translation, connect DeepSeek, TokenDance, OpenAI, Anthropic or OpenRouter. Refinement cleans up repetitions and punctuation. Dictation translation works independently and edits before translating. Enable Translate selected text, select a passage and press ⌘ + Shift + T on macOS or Ctrl + Shift + T on Windows and Linux to replace it. Both translation tools share a target language. Your provider receives the relevant text and may charge for use.',
        ),
      ],
    ],
  }
}

function privacy(lang: Language): SiteDocument {
  const t = (cn: string, en: string) => (lang === 'zh' ? cn : en)
  return {
    path: 'privacy',
    lang,
    title: t('隐私与数据', 'Privacy & data'),
    description: t(
      '语音识别在电脑上完成。下面列出了哪些内容会留在本机，以及哪些操作会向外部服务发送数据。',
      'Speech recognition runs on your computer. See what stays on your device and when Voice Key contacts an external service.',
    ),
    sections: [
      [
        'audio',
        t('录音和识别', 'Audio and recognition'),
        t(
          '所有识别模型都在本机运行，包括实时预览和 Qwen3 二次识别。整段录音转写时会用到本机临时音频文件，处理结束后应用会尝试清理。识别、润色和翻译都不会把麦克风音频发送给服务商。',
          'All speech models run locally, including live previews and the Qwen3 second pass. Transcription after recording uses temporary local audio files that the app attempts to remove after processing. Recognition, refinement and translation do not send microphone audio to a provider.',
        ),
      ],
      [
        'history',
        t('历史、词典和密钥', 'History, dictionary and keys'),
        t(
          '最终听写文字和录音时长保存在本机，直到你删除记录或清空历史。可以在「历史记录」里搜索和复制。模型、词典和服务商 API Key 也保存在本机应用数据目录。密钥在界面上默认隐藏，仍需保护本机配置文件和备份。',
          'Final dictation text and recording duration stay on your computer until you delete entries or clear history. Search and copy them from History. Models, dictionary terms and provider API keys also live in the local app data directory. Keys are masked in the interface. Protect access to local configuration files and backups.',
        ),
      ],
      [
        'writing',
        t('语音润色和翻译', 'Refinement and dictation translation'),
        t(
          '开启任一功能后，应用会在录音结束后把整段转写和用户词典中的词条一起发给你配置的模型服务。实时草稿不会逐句发送。测试连接时会发送测试文字和包含词典的提示词。服务商的数据政策和费用适用。',
          'With either feature enabled, your configured provider receives the full transcript and dictionary terms after recording. Live partials are not streamed to the provider. Connection tests use a sample message and a prompt that includes dictionary terms. Provider fees and data policies apply.',
        ),
      ],
      [
        'selection',
        t('选中文本和剪贴板', 'Selection and clipboard'),
        t(
          '触发选区翻译时，应用通过剪贴板读取选中文字，发送给服务商翻译，不附带用户词典。确认选区内容未变后，应用会粘贴译文并尝试恢复剪贴板。部分系统上的听写输入也会暂用剪贴板，剪贴板管理器可能保留副本。',
          'When you trigger selection translation, Voice Key copies the selection and sends the text to your provider without your dictionary. It checks that the selected text is unchanged, pastes the translation and tries to restore the clipboard. Dictation also uses the clipboard on some systems. Clipboard managers may retain copies.',
        ),
      ],
      [
        'network',
        t('其他网络请求', 'Other network requests'),
        t(
          '下载模型、检查 GitHub 更新、连接服务商和刷新润色术语表会使用网络。下载高精度或实时模型时，应用会向 Cloudflare 查询出口所在国家或地区的代码，用于排列下载源，不保存或记录公网 IP。本站的演示只播放预设文字，不请求麦克风权限。',
          'Model downloads, GitHub update checks, provider connections and glossary refreshes use the network. For High accuracy and Live preview downloads, the app requests a country code from Cloudflare to order download sources. It does not store or log your public IP. This site uses preset demo text and never requests microphone access.',
        ),
      ],
      [
        'offline',
        t('离线听写', 'Offline dictation'),
        t(
          '提前下载并选中本地模型，关闭语音润色、语音翻译和选区翻译。断网后仍能完成听写和文字输入。重新联网后，应用仍可能检查更新。',
          'Download and select a model in advance. Turn off refinement, dictation translation and selection translation. Dictation and text insertion will work offline. The app may still check for updates when connected.',
        ),
      ],
    ],
  }
}

export const documents = [guide('en'), guide('zh'), privacy('en'), privacy('zh')]
