# main/

## Microphone Selection

The selected microphone is stored by `config-manager.ts` as part of ASR config.
`audio/session-manager.ts` reads that value when a recording session starts and
forwards the device ID to the hidden recording renderer. An empty value keeps the
existing system-default microphone behavior.

Electron 主进程目录，负责窗口管理、IPC、录音编排、ASR/润色调用与文本注入。

## 文件列表

- `main.ts` - 应用入口，初始化历史存储、窗口、托盘、IPC、服务与录音流程；仅打包后的应用注册系统开机自启，Windows/macOS 使用 Electron 登录项，macOS 通过 `wasOpenedAtLogin` 判断后台启动，Linux 使用用户级 XDG autostart，开发环境不会写入裸 Electron 启动项。
- `i18n.ts` - 主进程 `i18next` 初始化与语言广播。
- `env.ts` - 开发/生产环境资源路径解析。
- `config-manager.ts` - 基于 `electron-store` 的配置持久化，含旧版润色 Base URL 配置到 OpenAI/Anthropic/DeepSeek/OpenRouter/custom-compatible 的迁移与润色输出英文开关迁移；独立保存润色和语音输入翻译开关，并判断是否需要语音后处理。各 Provider（含 Anthropic）独立保存 API Key，普通配置读取只返回占位符，设置窗口可通过受限 IPC 按需读取原文；无法读取的旧版 `enc:` 密文不会作为有效 Key 使用。
- `logger.ts` - `electron-log` 初始化与日志保留策略。
- `history-manager.ts` - 使用 `node:sqlite` 保存听写历史，首次启动事务迁移旧 JSON，后续启动补导入旧版本新增记录；提供最新一条成稿的只读查询、游标分页、搜索和含每日次数的首页汇总，迁移失败时暂用可读的旧 JSON。所有存储路径永久保留历史，仅主动删除/清空时移除记录。
- `history-manager.test.ts` - 覆盖旧数据迁移、重复启动、分页顺序、搜索、统计、删除与损坏数据。
- `hotkey-manager.ts` - Electron `globalShortcut` 管理。
- `iohook-manager.ts` - Windows、macOS 与 Linux X11 的 `uiohook-napi` 键盘监听；原生模块按需加载，Hyprland Wayland 不初始化该后端；提供严格命中与忽略额外按键的持续按住检测。
- `asr-provider.ts` - 本地离线 ASR 转写入口 `transcribeLocalAudio`，按配置 `asr.classicModel` 分发到 `Qwen3-ASR-0.6B int8`（高精度）或 `SenseVoiceSmall int8`（旧版兼容）并规范化识别结果。
- `asr-runtime-controller.ts` - 共享的本地/流式 ASR 运行时与模型资产控制器，基于原生 `sherpa-onnx-node` 统一管理 Worker 生命周期、超时、内存监控、自适应空闲卸载、模型清单、可恢复下载、验证与删除。
- `asr-model-storage.ts` - 统一管理 `userData/local-asr` 模型根目录；按识别模型（`qwen3-asr` / `classic` / `streaming`）打开对应的模型安装目录，仅允许递归删除白名单中的直接子目录，并在启动时幂等清理已退役的 Paraformer/独立标点模型目录。
- `asr-model-storage.test.ts` - 模型目录打开映射、删除路径保护与旧流式资产清理回归测试，确保保留 `sensevoice`、`qwen3-asr` 与 `x-asr-480ms` 活跃目录，并拒绝根目录、嵌套目录和目录外路径。
- `download-region.ts` - 模型实际下载前通过 Cloudflare trace 静默解析公网出口的两位国家码；不存储、不记录公网 IP，4 秒内检测失败则保持配置顺序。`CN` 优先 ModelScope 与 `hf-mirror.com`，其他已知国家优先 Hugging Face。
- `download-region.test.ts` - 公网国家码解析、检测失败降级，以及中国/美国/其他海外下载源排序的回归测试。
- `download-sources.ts` - 按地域排序后的顺序尝试模型下载源；首选源失败后自动切换备用源，全部失败才返回错误。
- `local-asr-manager.ts` - 旧版标准识别（SenseVoiceSmall int8）ONNX 模型状态检测、按需下载、SHA-256 校验、显式删除与 worker 线程识别；保留向后兼容以便老用户平滑迁移。
- `local-asr-worker.ts` - Worker 线程内通过原生 `sherpa-onnx-node` 创建并缓存 SenseVoice `OfflineRecognizer`，执行模型校验与本地 WAV 转写。
- `qwen3-asr-audio.ts` - 按物理内存选 Qwen3 单段上限（24 GiB 起 60 秒、16 GiB 起 30 秒、更小机型 20 秒）。未超限整段解码，超限时在每段最后四分之一内选择低能量切点，至少留 5 秒尾段。热词按 UTF-8 字节预算取完整词，预留音频、提示和输出空间。分段识别后再拼接全文。
- `qwen3-asr-audio.test.ts` - 覆盖热词边界、不同内存配置、整段识别、五分钟音频采样连续性、尾段长度与中英文分段拼接。
- `qwen3-cpu.conf` - sherpa-onnx 原生 CPU 配置，禁用内存池与内存模式缓存，减少长音频临时张量的常驻占用。通过 electron-builder 的 extraResources 复制到 ASAR 外。
- `qwen3-asr-manager.ts` - 高精度识别模型 `Qwen3-ASR-0.6B int8` 的状态检测、按地域排序的双源可恢复下载、SHA-256 校验、显式删除、WAV 文件转写与流式 Two-Pass PCM 精修接口；自动透传个人词典热词。
- `qwen3-asr-worker.ts` - Worker 线程内通过原生 `sherpa-onnx-node` 缓存 Qwen3-ASR `OfflineRecognizer`（按模型目录与热词变化重建），支持整段 WAV 与内存 PCM 输入及超长音频分段解码。
- `streaming-asr-manager.ts` - 管理 X-ASR-zh-en 480 ms 模型目录与可恢复下载；负责流式会话、PCM 队列、显式删除、已消费帧确认、5 秒积压上限、可中断推理和自适应空闲卸载。当 `Qwen3-ASR-0.6B` 已下载就绪时，同步缓存会话 PCM 并在松键后自动执行 Two-Pass 高精度定稿（异常时平滑回退到流式草稿）。
- `streaming-asr-audio.ts` - 维护单次流式会话的真实输入采样率，阻止中途切换，并按该采样率计算收尾静音的样本数。
- `streaming-asr-audio.test.ts` - 覆盖 48 kHz 输入采样率保持、异常采样率切换拒绝，以及 500 ms 收尾静音样本数。
- `streaming-asr-worker.ts` - Worker 线程内通过原生 `sherpa-onnx-node` 缓存在线 Zipformer2 Transducer recognizer，顺序接收 PCM、处理端点、合并分段；结束时沿用该会话真实输入采样率补 500 ms 静音刷新末词，并输出带模型原生标点与英文大小写的 partial/final text。
- `streaming-asr-text.ts` - 对齐 X-ASR 官方部署层的文本规范化：只清理中文字符/标点和 ASCII 标点前的模型 token 空格，不改写词语或中英边界。
- `refine/` - 文本润色模块，使用 OpenAI-compatible Chat Completions 或 Anthropic Messages 做后处理、动态 prompt 组装、远程术语表缓存刷新与连接校验。
- `translation/` - 文本翻译模块，通过快捷键复制选中文本 → LLM API 翻译 → 粘贴替换，复用润色 API 配置。
- `text-injector.ts` - 跨平台文本注入入口；Windows/macOS/Linux X11 按需加载 `@nut-tree-fork/libnut-*`，Omarchy/Hyprland 使用短暂存活的 `wl-copy --sensitive` 剪贴板与 `wtype` Wayland 虚拟键盘以保证多语言和多行文本保真，并避开 Electron Wayland 剪贴板所有权及输入法虚拟键盘导致的 Hyprland 按键名解析失败。
- `text-injector.test.ts` - 覆盖 macOS 辅助功能授权、写入失败、跨平台换行和剪贴板变更期间的恢复行为。
- `updater-manager.ts` - GitHub Releases 更新检查、发布链接校验与固定仓库主页跳转。
- `audio/` - 录音会话与分段转写流水线。
- `hotkey/` - 快捷键解析、按住说话、翻译和重新输入上次听写。
- `tray/` - 托盘菜单与本地化刷新。
- `window/` - 后台窗口、设置窗口与 HUD 管理。
- `notification/` - 系统通知封装。
- `ipc/` - IPC 处理器模块。
- `platform/` - Linux 会话检测、Hyprland socket2/受管理配置、合成器剪贴板快捷键、XDG 自启动与延迟原生键盘后端。

## User dictionary

`config-manager.ts` persists the shared personal dictionary and validates all entries
before writes. Old installations start with an empty dictionary. `main.ts` supplies
the same terms to the existing single LLM refinement/translation request.

`streaming-asr-manager.ts` snapshots the dictionary for each session. The worker
uses modified beam search when usable terms exist and greedy search otherwise;
it rebuilds its cached recognizer when the dictionary changes, between sessions.
`streaming-asr-hotwords.ts` derives a coverage-first, fewest-piece vocabulary from
X-ASR's pinned `tokens.txt`, since the release does not include training BPE scores.
It separates Chinese characters into word boundaries, keeps English phrases and
case variants, and excludes complete phrases that cannot be encoded or contain
score directives. `hotwords.vocab` contains only model tokens, never user terms.
This vocabulary is a decoding-bias approximation, not the training tokenizer.
`streaming-asr-hotwords.test.ts` covers mixed text, punctuation and rejected terms.

## ASR resource and download limits

- `asr-runtime-policy.ts` budgets inference to one thread on battery and up to
  four on AC (capped at half of logical cores), watches main-process RSS including
  native ONNX Runtime allocations (2.5–4 GiB according to host memory, with a
  temporary ceiling of up to 6 GiB during Qwen3 decoding on larger machines,
  still bounded by a quarter of RAM on those machines), and
  serializes model-management operations. Idle timers recheck battery/memory
  conditions.
- `asr-download.ts` streams HTTPS downloads with cancellation and a size bound,
  throttles progress, verifies SHA-256, and reuses completed staging files across
  failure, cancellation and restart. Unfinished files restart from zero.
- `asr-download.test.ts` verifies cache reuse, corrupt-file replacement and abort.
- `local-asr-manager.test.ts` covers active/queued cancellation, inference deadlines
  and warm reuse/idle termination.
- `asr-runtime-policy.test.ts` covers battery budgets, shared decode and idle RSS limits, and exclusive
  model-management operations.
- `streaming-asr-manager.test.ts` covers acknowledged backlog budgets, forced
  cancellation, missing audio and hung-worker timeouts.
- `pcm-worklet.test.ts` checks peak-limited gain and flush ordering.

Classic capture submits one complete recording, without periodic cuts. Long
recordings increase inference cost; transcription is bounded by a five-minute
worker deadline, and the entire processing phase by six minutes. Cancellation
terminates the worker rather than waiting for synchronous inference. Streaming
uses a five-second unconsumed-audio budget. Cold loading permits up to twenty
seconds of audio and must catch up within thirty seconds after loading. Overload
is rejected explicitly; no frames are silently discarded.
`runtimeState` distinguishes downloaded files from loading/loaded recognizers.
