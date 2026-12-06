export const MODIFIER_KEYS = ['Command', 'Control', 'Alt', 'Shift'] as const

const RESERVED_HOTKEYS = new Set([
  'Command+Q',
  'Command+W',
  'Command+Tab',
  'Command+H',
  'Command+M',
  'Command+C',
  'Command+V',
  'Command+X',
  'Command+Z',
  'Command+A',
  'Command+S',
  'Command+N',
  'Command+O',
  'Command+P',
  'Control+Q',
  'Control+W',
  'Control+Tab',
])

const SPECIAL_KEY_MAP: Record<string, string> = {
  Meta: 'Command',
  Control: 'Control',
  Alt: 'Alt',
  Shift: 'Shift',
  ' ': 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
}

const SYMBOL_MAP: Record<string, string> = {
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash',
  ';': 'Semicolon',
  "'": 'Quote',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  '-': 'Minus',
  '=': 'Equal',
  '`': 'Backquote',
}

const MAC_KEY_LABELS: Record<string, string> = {
  Command: '⌘',
  Control: '⌃',
  Alt: '⌥',
  Shift: '⇧',
  Space: '␣',
  Enter: '↵',
  Escape: 'Esc',
}

const WIN_KEY_LABELS: Record<string, string> = {
  Command: 'Win',
  Control: 'Ctrl',
  Alt: 'Alt',
  Shift: 'Shift',
  Space: 'Space',
  Enter: 'Enter',
  Escape: 'Esc',
}

export type HotkeyValidationMessage = 'missing' | 'conflict' | 'multiple' | 'modifierOnly'

export interface HotkeyValidationOptions {
  /** PTT supports a bare modifier (e.g. Alt); other hotkeys require a main key. */
  allowModifierOnly?: boolean
}

export function isAcceleratorModifier(key: string): boolean {
  return (MODIFIER_KEYS as readonly string[]).includes(key)
}

export function getHotkeyKeyLabel(
  key: string,
  isMac = window.electronAPI?.platform === 'darwin',
): string {
  return (isMac ? MAC_KEY_LABELS : WIN_KEY_LABELS)[key] ?? key
}

export function normalizeKey(e: KeyboardEvent): string | null {
  const { key, code } = e
  if (key === 'Escape') return null
  if (SPECIAL_KEY_MAP[key]) return SPECIAL_KEY_MAP[key]
  if (/^F\d+$/.test(key)) return key
  if (/^[a-zA-Z0-9]$/.test(key)) return key.toUpperCase()
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (SYMBOL_MAP[key]) return SYMBOL_MAP[key]
  return key.length === 1 ? key : null
}

export function buildAccelerator(keys: Set<string>): string {
  const modifiers = MODIFIER_KEYS.filter((m) => keys.has(m))
  const mainKeys = [...keys].filter((k) => !isAcceleratorModifier(k))
  if (modifiers.length === 0 && mainKeys.length === 0) return ''
  const mainKey = mainKeys[mainKeys.length - 1]
  return mainKey ? [...modifiers, mainKey].join('+') : modifiers.join('+')
}

export function formatHotkey(accelerator: string, fallback = ''): string {
  if (!accelerator) return fallback
  const isMac = window.electronAPI?.platform === 'darwin'
  const parts = accelerator.split('+').map((part) => getHotkeyKeyLabel(part, isMac))
  return parts.join(isMac ? ' ' : '+')
}

export function validateHotkey(
  accelerator: string,
  options: HotkeyValidationOptions = {},
): {
  valid: boolean
  messageKey?: HotkeyValidationMessage
} {
  const { allowModifierOnly = true } = options
  if (!accelerator) return { valid: false, messageKey: 'missing' }
  if (RESERVED_HOTKEYS.has(accelerator)) return { valid: false, messageKey: 'conflict' }

  const nonModifiers = accelerator.split('+').filter((part) => !isAcceleratorModifier(part))
  if (nonModifiers.length > 1) return { valid: false, messageKey: 'multiple' }
  if (!allowModifierOnly && nonModifiers.length === 0) {
    return { valid: false, messageKey: 'modifierOnly' }
  }
  return { valid: true }
}

export function isModifierOnly(key: string): boolean {
  return key === 'Meta' || key === 'Control' || key === 'Alt' || key === 'Shift'
}

export function hasNonModifierKey(keys: Set<string>): boolean {
  return [...keys].some((k) => !isAcceleratorModifier(k))
}
