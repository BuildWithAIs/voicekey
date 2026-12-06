# ui/

shadcn/ui 组件库，基于 Radix UI 原语与 Recharts 封装的可复用基础 UI 组件。

## 组件列表

### 表单组件

- `button.tsx` - 按钮（default, destructive, outline, secondary, ghost, link）
- `input.tsx` - 文本输入框
- `label.tsx` - 表单标签
- `select.tsx` - 下拉选择器
- `switch.tsx` - 开关切换

### 反馈与数据展示

- `alert.tsx` - 警告/提示框
- `dialog.tsx` - 模态对话框
- `sonner.tsx` - Toast 通知（基于 Sonner）
- `chart.tsx` - Recharts `ChartContainer` 响应式图表容器

## 使用方式

所有组件通过 `@/components/ui/xxx` 导入，样式依赖 `src/index.css` 中的主题 CSS 变量。
