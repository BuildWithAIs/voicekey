# pages/

## Microphone Selection

`SettingsPage.tsx` detects available audio-input devices in the renderer, lets
the user persist a selected microphone, and keeps the system default as the
unchanged fallback. If Chromium or the OS replaces a saved device ID,
Settings automatically rebinds it only when exactly one currently available
device has the same exposed label; ambiguous duplicate labels still require an
explicit user choice.

路由页面组件目录。

## 文件

- `HomePage.tsx` - 语音输入概览首页：累计字数、动态里程碑、活跃天数、录音时长和统计口径；聚焦窗口与可见时每分钟刷新汇总，失败可重试，不加载转录正文。常规桌面窗口按可用高度单屏排布，窄小窗口保留滚动以确保内容可访问。
- `SettingsPage.tsx` - 设置页主入口，固定显示自动保存状态，按语音输入、润色与翻译、快捷键、通用分组。默认打开语音输入，`#/settings/text` 直达润色与翻译。
- `settings/` - 设置页模块化子组件与状态 Hooks（自动保存、ASR 模型与麦克风、LLM 润色与翻译、Linux/Omarchy 集成、功能状态、更新与共用控件）。
- `settings-config.ts` - 设置页配置归一化、润色连接字段完整性判断、连接变更后的润色功能开关 reconcile（完整保留/恢复、不完整快照后关闭）、按连接指纹（provider/端点/模型/密钥）短时缓存连接检测结果（TTL 内切回不再重复实测）与保存后密钥遮罩同步；仅替换本次已保存且未再次编辑的密钥，避免 IPC 往返覆盖并发输入。
- `settings-config.test.ts` - 设置页原有 ASR 模式选择兼容、润色连接完整性、Provider 切换功能开关 reconcile、连接指纹稳定性/失效与检测缓存 TTL、保存后密钥遮罩与并发编辑保留回归测试。
- `HistoryPage.tsx` - 历史记录页：主进程搜索和排序、每次 50 条的游标分页、按天分组、详情、复制、删除与清空。

- `DictionaryPage.tsx` - 独立用户词典页面：读取共用配置，添加或删除时立即保存词典局部更新，显示保存/失败状态与加载重试；按当前识别模式说明热词生效方式，标准模式未开启润色时提供设置入口。保存期间阻止并发写入，失败保留原词条与输入草稿。
