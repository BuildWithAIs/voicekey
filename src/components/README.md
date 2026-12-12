# components/

## Microphone Selection

`AudioRecorder.tsx` accepts an optional microphone device ID from
`RecordingStartPayload`, records from that device when available, falls back to
the system default when unavailable, and asks main to stop if the stream ends
mid-session.

React 组件目录，包含应用级组件与 `ui/` 组件库。

## 子目录

### `ui/`

基于 shadcn/ui 与 Radix UI 的基础组件集合。

## 文件

### `AudioRecorder.tsx`

后台无头录音组件，负责：

- 监听主进程的录音开始/停止事件。
- 按键后并行准备流式 worklet 与麦克风；快速松键等待采集初始化完成，避免直接提交空音频。正常松键后继续采集 250 ms 真实尾音再停止/flush；取消立即释放资源并丢弃数据。麦克风打开前的声音无法恢复。
- 在单次会话内保持同一条 `MediaStream` 与 `AudioContext`。
- 经典模式在整次录音中保持同一个 `MediaRecorder`，松键后发送一份完整音频；不定时停录/切段。
- 流式模式通过 AudioWorklet 每约 100 ms 发送 Float32 PCM；停止时先 flush 最后一帧再发送 final marker。
- 在 5 分钟上限时自动请求停止会话。
- 以 20 Hz 向主进程同步音量；错误、停止确认和麦克风回退携带会话 ID，取消时立即丢弃采集数据；主动停录请求携带会话 ID，并区分麦克风结束与时长上限。

### `HUD.tsx`

录音浮条跟随明暗主题，底边固定，展示麦克风、实时音量、计时和取消按钮。转写预览向上展开，最多三行并自动跟随最新内容。处理时保留预览并显示当前阶段，成功时单行预览实际输入结果，超长部分省略，鼠标可穿透。长错误信息可滚动阅读。状态支持屏幕阅读器，动画尊重减少动态效果设置。

### `HotkeyRecorder.tsx`

设置页快捷键行，支持点击键帽或修改按钮录制新组合、取消和冲突提示。重新输入的快捷键可以在修改时清除。

### `Waveform.tsx`

录音时订阅麦克风音量，以最近 27 个采样绘制波形。静音时保持平直，离开录音状态后取消订阅。

### `HotkeyKeys.tsx`

将 Electron Accelerator 字符串渲染成一组实体键帽（按平台映射 ⌘ ⌥ ⇧ ⌃ 等符号）。

### `HotkeySettings.tsx`

快捷键配置卡片：录音、重新输入上次听写、打开设置与翻译快捷键统一使用录制控件，含校验与重置；录音快捷键支持单修饰键。

### `LogViewerDialog.tsx`

日志查看对话框，展示主进程日志尾部内容，在小窗口内独立滚动。

### `InteractiveCharts.tsx`

首页分析面板：字数/次数/时长切换、7/30/90 天、全部历史和历史截止日期选择、紧邻上一周期虚线对比、日期提示、本期摘要与弹窗每日明细。全部历史自动按日/周/月/年聚合图表，每日明细每页 50 天，隐藏无意义的上期对比。图表随首页剩余高度自适应，明细弹窗独立滚动。查看范围不影响永久保留。

### `UserDictionary.tsx`

独立词典页编辑器：输入框展示热词示例并关联用途说明，支持添加、重复提示、删除与大小写不敏感搜索，有词条时显示计数与搜索框；本地校验与主进程共用规则。保存成功后清空草稿，失败时保留以便重试。

### `MicrophoneTest.tsx`

设置页的十秒麦克风电平测试，分段显示音量，不保存录音。切换设备、离开语音输入页或正式录音开始时释放采集资源。

### `AudioRecorder.test.ts`

覆盖超过 30 秒仍连续采集、停止后只发送一个文件、250 ms 尾音、初始化期间快速松键、流式尾帧与结束标记顺序、尾音期间取消、权限请求迟到和旧停止消息隔离。
