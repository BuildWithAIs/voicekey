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

- `HomePage.tsx` - 语音输入概览首页：按住说话和重新输入的快捷键提示、累计字数、动态里程碑、活跃天数、录音时长和统计口径；聚焦窗口与可见时每分钟刷新汇总，失败可重试，不加载转录正文。常规桌面窗口按可用高度单屏排布，窄小窗口保留滚动以确保内容可访问。
- `SettingsPage.tsx` - 设置页主入口，自动保存，仅在出错时提示，按语音输入、润色与翻译、快捷键、通用分组。默认打开语音输入，`#/settings/text` 直达润色与翻译。
- `settings/` - 设置页模块化子组件与状态 Hooks（自动保存、ASR 模型与麦克风、LLM 润色与翻译、Linux/Omarchy 集成、更新、日志与共用控件）。
- `settings-config.ts` - 识别模式、麦克风和增益按改动分组保存，设置页配置归一化、润色连接字段完整性判断、连接变更后的润色功能开关 reconcile（完整保留/恢复、不完整快照后关闭）、按连接指纹（provider/端点/模型/密钥）短时缓存连接检测结果（TTL 内切回不再重复实测）与保存后密钥遮罩同步；仅替换本次已保存且未再次编辑的密钥，避免 IPC 往返覆盖并发输入。
- `settings-config.test.ts` - 设置页原有 ASR 模式选择兼容、润色连接完整性、Provider 切换功能开关 reconcile、连接指纹稳定性/失效与检测缓存 TTL、保存后密钥遮罩与并发编辑保留回归测试。
- `HistoryPage.tsx` - 历史记录页：输入法完成组字后搜索，搜索期间保留焦点。按天分组，支持排序、每次 50 条的游标分页、复制、删除与清空。宽屏右侧显示详情，窄屏在选中行展开全文。
- `history-refresh.ts` / `history-refresh.test.ts` - 窗口重新聚焦时合并新听写，保留已加载分页和手动选中的记录，覆盖两种排序及分页衔接。

- `DictionaryPage.tsx` - 独立用户词典页面：说明热词对听写的作用，按识别模型和语音后处理状态提示词典是否生效。读取共用配置，添加或删除时立即保存词典局部更新，仅在加载或保存失败时提示重试，旧版标准模式未启用词典纠错时提供设置入口。保存期间阻止并发写入，失败保留原词条与输入草稿。
