# shared/

## Microphone Selection

`ASRConfig` stores the low-volume toggle, selected microphone device ID, last known label, and mutually exclusive streaming-mode selection.
`RecordingStartPayload` carries the device ID from main to the hidden recorder,
and `MICROPHONE_INPUT` defines the renderer select sentinel plus config string
length caps.

主进程与渲染进程共享的类型、常量与多语言资源。

## 文件列表

- `types.ts` - 跨进程类型定义与 IPC 通道常量（打开仓库与打开发布页使用独立通道）；包含录音窗口主动停录的会话身份及来源、经典（含 `classicModel: 'sensevoice' | 'qwen3-asr'` 向后兼容字段）/流式 ASR 模式、历史记录分页与首页汇总（每日字数、次数、录音时长）、三套模型下载/删除状态、统一模型存储目录、本机性能建议配置快照、流式 PCM 载荷、带展示 ID、开始时间与实时 transcript 的 `OverlayFrame`、Linux/Omarchy 集成状态、Provider-aware LLM 润色配置及其余应用配置。
- `constants.ts` - SenseVoice（旧版兼容）、Qwen3-ASR-0.6B int8（`hf-mirror.com` / Hugging Face 双源）与 X-ASR-zh-en 480 ms（ModelScope / Hugging Face 双源）的版本、文件大小、SHA-256 元数据（运行时由公网国家动态排序），高精度与实时识别建议配置（6 逻辑核 / 16GB 档内存），以及 Qwen3 单段识别上限、录音限制和松键后 250 ms 真实尾音采集时长、各 Provider 的 GPT-6 Luna / DeepSeek V4.1 Flash / Claude Haiku 5.5 模型 ID（Anthropic 仅支持 Haiku 5.5，OpenRouter 也提供该模型，TokenDance 仅保留可关闭 thinking 的 DeepSeek 模型）、多语言听写编辑规则（JSON 中的 `dictated_text` 仅作数据，按整段语义重组表达、修复跨段断句和近音错误，保留事实与语气）、术语表及按模式互斥的原语言示例或目标语言翻译要求。语音翻译的中译英专项规则只用于英文目标。选中文本翻译使用独立的通用 prompt，无固定语言对示例，读取 JSON 中的 `selected_text`，保护语气、不确定性、原有结构及代码。
- `constants.test.ts` - 录音限制、X-ASR 文件总大小/哈希/下载源顺序、500 ms 收尾静音与录音资源上限、实时识别建议配置，以及多语言润色 prompt 长度、默认不受翻译目标影响、词表拼写、输出模式隔离、语音翻译专项规则和选中文本翻译在十种目标语言间仅替换语言名称的回归测试。
- `paste-hotkey.ts` - 主进程和设置页共用的重新输入快捷键校验，防止抢占普通输入、粘贴和录音组合。空字符串表示关闭快捷键。
- `host-capabilities.ts` - 根据逻辑核数与内存判定本机是否达到实时识别建议配置，并格式化确认框中的内存 GB。
- `host-capabilities.test.ts` - 5/6 核与 14.9/15 GiB 阈值，以及 CPU+内存同时判定的回归测试。
- `llm-config.ts` - 共享 LLM 配置 normalizer 与旧模型 ID 迁移工具；按 Provider 构造 Chat Completions 或 Anthropic Messages 端点、关闭 reasoning/thinking 参数，并为 TokenDance 连接生成 X-App-URL 应用归因请求头。Anthropic 使用固定 Haiku 5.5 模型及 low effort。
- `llm-config.test.ts` - 固定模型白名单、旧配置迁移、Anthropic/OpenRouter Haiku 5.5 端点与推理关闭策略，以及 TokenDance 归因头回归测试。
- `refine-glossary.txt` - 远程术语表的本地维护源文件，按“每行一个术语”组织，支持 `#` 注释行与 UTF-8 文本上传到 R2。
- `refine-url.ts` - 文本润色 Base URL 归一化与 `/chat/completions` 请求地址拼装工具。
- `i18n.ts` - 共享 i18n 资源与语言解析工具。
- `locales/en.json` - 英文文案资源。
- `locales/zh.json` - 中文文案资源。

## User dictionary

- `user-dictionary.ts` validates and normalizes the optional `AppConfig.userDictionary`
  list (200 entries, 80 characters each, 8000 characters total), preserving spelling
  and rejecting multiline/control-character input before persistence.
- `user-dictionary.test.ts` covers malformed payloads, limits and multilingual normalization.
- SenseVoice's default language is `auto`; its existing weights detect the spoken language.
