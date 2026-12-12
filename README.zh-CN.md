<div align="center">
  <a href="https://github.com/BuildWithAIs/voicekey">
    <img src="imgs/logo.png" alt="Voice Key 标志" width="96" height="96">
  </a>

  <h1>Voice Key</h1>

  <p><strong>面向 Windows、macOS 和 Linux 的本地优先按键语音输入工具。</strong></p>

  <p>
    按住快捷键说话，松开即可完成输入。Voice Key 在本机完成语音识别，按需使用你自己的
    LLM 服务润色文本，并把结果写入当前获得焦点的应用。
  </p>

  <p>
    <a href="README.md">English</a>
    · <a href="https://voicekey.buildwithais.com/zh/">项目网站</a>
    · <a href="https://github.com/BuildWithAIs/voicekey/releases/latest">下载</a>
    · <a href="https://github.com/BuildWithAIs/voicekey/issues">问题反馈</a>
  </p>

  <p>
    <a href="https://github.com/BuildWithAIs/voicekey/actions/workflows/ci.yml"><img src="https://github.com/BuildWithAIs/voicekey/actions/workflows/ci.yml/badge.svg" alt="CI 状态"></a>
    <a href="https://github.com/BuildWithAIs/voicekey/releases/latest"><img src="https://img.shields.io/github/v/release/BuildWithAIs/voicekey" alt="最新版本"></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/BuildWithAIs/voicekey" alt="MIT 许可证"></a>
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-2f363d" alt="支持平台">
  </p>
</div>

> [!NOTE]
> Voice Key 仍在积极开发中。目前发布的安装包尚未进行商业代码签名，因此安装时可能会看到
> Windows SmartScreen 或 macOS Gatekeeper 的安全提示。

## 为什么选择 Voice Key

Voice Key 让语音输入融入现有桌面工作流。它在后台运行，仅在按住录音快捷键时采集声音，
并把最终文本直接粘贴到光标所在位置。

- **本地优先识别** — 使用按需下载的 ONNX 模型在本机处理音频，无需 ASR API Key。
- **本地识别模型** — 选择 Qwen3 高精度识别，或用 X-ASR 边说边看中英文草稿。两者都安装后，实时识别会在松键后自动用 Qwen3 定稿。
- **可选文本润色** — 支持 OpenAI、Anthropic、DeepSeek、TokenDance 和 OpenRouter。
- **原位翻译** — 通过独立快捷键翻译当前选中文本，并在原应用中直接替换。
- **桌面原生工作流** — 支持全局快捷键、麦克风选择、状态 HUD、开机自启、更新检查和焦点
  应用文本注入。
- **本地历史记录** — 可搜索、复制、查看和删除输入记录；数据在本机永久保留，直到主动删除。
- **累计成就** — 查看累计字数、里程碑、活跃天数及输入趋势，切换指标并与上一周期对比。
- **中英文界面** — 可在设置中随时切换应用语言。

## 工作原理

```text
按住 PTT 录音快捷键
        ↓
采集麦克风音频
        ↓
在本机运行语音识别
        ↓
按需使用用户配置的 LLM 服务润色或翻译最终文本
        ↓
把结果注入当前应用，并保存到本地历史记录
```

Electron 主进程统一管理录音会话、模型文件、快捷键、凭据、历史记录、更新和文本注入。
语音识别在 Worker 线程中运行，避免模型推理阻塞应用界面。

### 识别模式

| 模式                 | 本地模型             | 使用体验                                           | 约需下载 |
| -------------------- | -------------------- | -------------------------------------------------- | -------- |
| **高精度识别**       | Qwen3-ASR-0.6B int8  | 松开后转写，适合中英混说                           | 941 MiB  |
| **实时识别**         | X-ASR 480 ms         | 说话时显示中英文草稿，模型原生输出标点与英文大小写 | 586 MiB  |
| **标准识别（旧版）** | SenseVoiceSmall int8 | 松开后识别普通话、英语、粤语、日语和韩语           | 229 MiB  |

高精度识别和实时校对需要 Voice Key v0.4.0 或更高版本。请在「设置 → 语音输入」下载 Qwen3。
可同时安装多个模型，每次选择一种识别方式。

模型文件保存在本机应用数据目录。应用会校验文件大小和 SHA-256 哈希。下载高精度或实时模型前，
应用会查询公网出口所在国家或地区的代码，不存储或记录公网 IP。中国大陆优先使用 hf-mirror.com
或 ModelScope，其他已知地区优先使用 Hugging Face。首选源失败时会尝试备用源。

## 安装

请从 [GitHub Releases](https://github.com/BuildWithAIs/voicekey/releases/latest) 下载最新版本。

| 平台                        | 安装包                      | 说明                                       |
| --------------------------- | --------------------------- | ------------------------------------------ |
| Windows x64                 | 安装程序（`.exe`）          | 安装包未签名，SmartScreen 可能会显示提示。 |
| macOS Intel / Apple 芯片    | 磁盘映像（`.dmg`）          | 需要麦克风和辅助功能权限。                 |
| Linux x86_64                | AppImage                    | 推荐用于常规 Linux X11 发行版。            |
| Omarchy / Arch Linux x86_64 | pacman 包（`.pkg.tar.zst`） | 提供受管理的 Hyprland 集成流程。           |

### 首次使用

1. 打开**设置**并选择麦克风。
2. 在**语音输入**中下载本地识别模型。首次下载完成后会自动启用。
3. 如需文本润色和翻译，配置自己的 LLM 服务。
4. 把光标放在任意输入框中，按住录音快捷键说话，松开后等待文本写入。

Windows 和 Linux 的默认录音快捷键是 `Control+Shift+Space`；macOS 的默认快捷键是
`Option`（`Alt`）。所有快捷键都可以在设置中修改。

如果文字没有出现在预期位置，点进目标输入框，从菜单栏或托盘选择**重新输入上次听写**。
也可以按下并松开 `Control+Command+V`（macOS）或 `Alt+Shift+Z`（Windows 和 Linux）。
此操作会输入本地历史记录中最新一条文字，无需再次调用模型，也不会重复计入统计。
可在**设置 → 快捷键**中更换或清除按键。已安装 Hyprland 集成的用户需在设置中更新绑定。

语音翻译失败时，原文会存入历史记录，输入框保持原样。仅润色失败时，会输入原文并显示提示。

### Windows

如果出现 SmartScreen 提示，请选择**更多信息**，确认安装包来自本仓库的 Releases 页面，
再选择**仍要运行**。

### macOS

应用需要以下权限：

- **麦克风**：录制需要转写的语音。
- **辅助功能**：监听录音快捷键，并把文字写入其他应用。

如果 macOS 提示未签名应用“已损坏”，请先把应用移动到 `/Applications`，再运行：

```bash
xattr -cr "/Applications/Voice Key.app"
```

随后前往**系统设置 → 隐私与安全性 → 辅助功能**，为 Voice Key 开启权限。

### Linux 与 Omarchy

在常规 x86_64 Linux 发行版中，为下载的 AppImage 添加执行权限后启动：

```bash
chmod +x "/path/to/Voice Key-Linux.AppImage"
"/path/to/Voice Key-Linux.AppImage"
```

部分新版发行版默认不包含 FUSE 2。如果 AppImage 提示缺少 `libfuse.so.2`，请安装系统的
`fuse2` 或 `libfuse2` 包，也可以使用 AppImage 的提取运行模式：

```bash
APPIMAGE_EXTRACT_AND_RUN=1 "/path/to/Voice Key-Linux.AppImage"
```

Omarchy 或 Arch Linux 用户可以安装下载的 pacman 包：

```bash
sudo pacman -U "/path/to/voice-key-package.pkg.tar.zst"
```

在 Omarchy/Hyprland 中，请打开**设置 → 快捷键 → Linux 与 Omarchy 集成**并点击**安装集成**。
Voice Key 只会管理 `~/.config/hypr/bindings.lua` 中带明确标记的配置块；安装时会检查
快捷键冲突、保留备份、重载 Hyprland，并在校验失败时自动回滚。

执行文本注入时，集成会通过 `wl-copy --sensitive` 临时提供剪贴板文本，并使用 `wtype`
Wayland 虚拟键盘发送粘贴快捷键；pacman 安装包已经声明这两个工具为依赖。

Linux X11 继续使用标准的全局键盘监听与文本注入后端。其他 Wayland 合成器尚未提供完整的
PTT 按下/释放支持；如果没有使用已适配的 Hyprland 集成，请切换到 X11 会话。

## 隐私与数据流

所有识别模型都在本机处理麦克风音频。

- **语音润色和语音翻译**会把整段转写和用户词典发送给所选服务商。测试连接时，发送的测试文字也会附带词典。
- **选区翻译**会发送选中的文字，不附带用户词典，并用译文替换选区。
- **历史记录和模型文件**保存在应用的本地用户数据目录。
- **API Key** 由 Electron 主进程管理，不会写入应用日志。

如需完全离线使用，请保持文本润色和翻译功能关闭。

## 从源码运行

### 环境要求

- [Node.js 26 LTS](https://nodejs.org/) + npm 12
- Electron 原生依赖所需的平台构建工具

### 开发环境

```bash
git clone https://github.com/BuildWithAIs/voicekey.git
cd voicekey
npm ci
npm run dev
```

常用命令：

```bash
npm run quality       # ESLint、格式检查、类型检查和测试
npm run type-check    # 仅运行 TypeScript 类型检查
npm test              # 运行单元测试
npm run build         # 生产构建与当前平台安装包
```

类型检查使用 TypeScript 7。ESLint 等依赖 JavaScript 编译器 API 的工具使用 TypeScript 6 兼容包。请通过 `npm run type-check` 检查类型，避免直接运行 `tsc` 时选到旧版编译器。

构建产物会写入 `release/<version>/`。项目网站是 `website/` 下独立的 Astro 项目，可使用
根目录中的 `website:*` npm 脚本进行开发和构建。

## 项目结构

```text
electron/
  main/       Electron 生命周期、录音、ASR、快捷键、LLM、历史记录和文本注入
  preload/    通过 contextBridge 暴露给渲染窗口的类型化 API
  shared/     跨进程类型、常量、模型元数据与多语言资源
src/
  components/ React UI、录音桥接、HUD、图表与通用组件
  pages/      首页、设置和历史记录页面
website/      部署到 Cloudflare Workers Static Assets 的 Astro 项目网站
public/       桌面渲染进程使用的运行时资源
build/        安装包图标与打包资源
```

各目录内的 README 提供了更详细的职责地图。追踪运行时或界面改动时，可以先阅读
[`electron/README.md`](electron/README.md) 和 [`src/README.md`](src/README.md)。

## 参与贡献

欢迎提交贡献。发起 Pull Request 前，请：

1. 先搜索[现有 Issues](https://github.com/BuildWithAIs/voicekey/issues)，或为缺陷和建议创建范围
   清晰的新 Issue。
2. 把系统权限操作保留在 Electron 主进程，并校验渲染进程传入的 IPC 数据。
3. 当行为或模块职责发生实质变化时，同步更新对应目录的 README。
4. 运行 `npm run quality`，并在 PR 中说明已经验证的平台或运行链路。
5. 使用 [Conventional Commits](https://www.conventionalcommits.org/) 风格的提交信息。

请勿在 Issue 或日志中包含 API Key、转写正文或原始录音。

## 开源协议

Voice Key 使用 [MIT License](LICENSE) 开源。

## 用户词典

从侧边栏进入独立的「用户词典」页面，搜索、添加和删除人名、产品名和专业术语。
添加或删除后立即自动保存。高精度和实时识别会在本机参考可用的词条，
旧版标准识别仅在开启语音润色或语音翻译后使用词典。
添加词条不会自动开启云端处理。热词会提高候选词的优先级，不保证命中或强制替换。
