# window/

主进程窗口管理模块，负责后台录音、设置窗口与 HUD 浮窗。

## 文件

- `index.ts` - 窗口模块统一导出。
- `common.ts` - 共享 `createDefaultWebPreferences` 与 `loadRendererWindow` 窗口加载助手。
- `background.ts` - 隐藏后台窗口（AudioRecorder）创建与管理；渲染进程崩溃/无响应时触发回调（中止录音会话）并延迟重载页面恢复录音能力。
- `settings.ts` - 设置窗口创建、启动时最大化铺满工作区、聚焦与标题更新；Windows/macOS 保留既有 hiddenInset/毛玻璃参数，Linux 使用不透明背景以适配窗口管理器。
- `overlay.ts` - 在指针所在屏幕工作区底部显示非聚焦 HUD，Wayland 回退到主屏，保留 Hyprland 规则所需的固定窗口标题。渲染器订阅后发送最新状态并开始计时。按展示 ID 校验取消、关闭和悬停操作，Linux 按卡片范围设置鼠标响应区域。听写和翻译成功提示均可点击穿透，固定显示 800 ms，只有错误提示会因悬停延时。
- `overlay.test.ts` - 覆盖首次加载、跨屏定位、过期操作、成功提示穿透和计时、错误悬停延时、窗口重建、音量范围和 Linux 点击区域。
