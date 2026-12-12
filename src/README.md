# src/

渲染进程目录，负责 React UI 与前端逻辑。

## 目录结构

- `components/` - 应用组件与 UI 组件库，包含后台 `AudioRecorder`、HUD 等。
- `pages/` - 路由页面：`Home`、`Dictionary`、`Settings`、`History`。
- `layouts/` - 布局组件。
- `lib/` - 工具函数。

## 入口与全局

- `App.tsx` - Hash 路由入口；根据窗口类型渲染后台录音组件、HUD 或主界面，支持从词典直达润色与翻译设置。
- `main.tsx` - React 启动入口与渲染进程 i18n 初始化。
- `index.css` - Tailwind 基础样式与主题变量，首页单屏自适应布局、设置页分区滚动与控件样式，侧栏星标动效，以及 HUD 明暗主题、浮条布局与减弱动态效果样式。
- `global.d.ts` - `window.electronAPI` 类型声明。
- `vite-env.d.ts` - Vite 环境类型声明。
