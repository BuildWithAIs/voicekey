export type UiohookKeyMap = Record<string | number, string | number>

const MODIFIER_ALIASES: Record<string, { name: string; key: string }> = {
  command: { name: 'meta', key: 'Meta' },
  cmd: { name: 'meta', key: 'Meta' },
  meta: { name: 'meta', key: 'Meta' },
  control: { name: 'ctrl', key: 'Ctrl' },
  ctrl: { name: 'ctrl', key: 'Ctrl' },
  alt: { name: 'alt', key: 'Alt' },
  option: { name: 'alt', key: 'Alt' },
  shift: { name: 'shift', key: 'Shift' },
}

const SPECIAL_KEY_NAMES: Record<string, string> = {
  SPACE: 'Space',
  ENTER: 'Enter',
  RETURN: 'Enter',
  TAB: 'Tab',
  BACKSPACE: 'Backspace',
  DELETE: 'Delete',
  ESCAPE: 'Escape',
  ESC: 'Escape',
  UP: 'ArrowUp',
  DOWN: 'ArrowDown',
  LEFT: 'ArrowLeft',
  RIGHT: 'ArrowRight',
  HOME: 'Home',
  END: 'End',
  PAGEUP: 'PageUp',
  PAGEDOWN: 'PageDown',
  INSERT: 'Insert',
  CAPSLOCK: 'CapsLock',
  NUMLOCK: 'NumLock',
  PRINTSCREEN: 'PrintScreen',
  COMMA: 'Comma',
  PERIOD: 'Period',
  SLASH: 'Slash',
  BACKSLASH: 'Backslash',
  SEMICOLON: 'Semicolon',
  QUOTE: 'Quote',
  BRACKETLEFT: 'BracketLeft',
  BRACKETRIGHT: 'BracketRight',
  MINUS: 'Minus',
  EQUAL: 'Equal',
  BACKQUOTE: 'Backquote',
}

export function parseAccelerator(
  accelerator: string,
  keyMap: UiohookKeyMap,
): { modifiers: string[]; key: number } | null {
  const parts = accelerator.split('+')
  const keyStr = parts.pop()
  if (!keyStr) return null

  const modifiers = parts.map((part) => {
    const lower = part.toLowerCase()
    return MODIFIER_ALIASES[lower]?.name ?? lower
  })

  const key = keyToUiohookCode(keyStr, keyMap)
  if (key === null) {
    console.warn(`[Hotkey:Parser] Unknown key "${keyStr}", falling back to Space`)
    return { modifiers, key: keyMap.Space as number }
  }

  return { modifiers, key }
}

function keyToUiohookCode(keyStr: string, keyMap: UiohookKeyMap): number | null {
  const upper = keyStr.toUpperCase()
  const specialName = SPECIAL_KEY_NAMES[upper]
  if (specialName && typeof keyMap[specialName] === 'number') {
    return keyMap[specialName] as number
  }

  const fMatch = upper.match(/^F(\d+)$/)
  if (fMatch) {
    const fNum = Number.parseInt(fMatch[1], 10)
    if (fNum >= 1 && fNum <= 24 && typeof keyMap[`F${fNum}`] === 'number') {
      return keyMap[`F${fNum}`] as number
    }
  }

  if (/^[A-Z]$/.test(upper) && typeof keyMap[upper] === 'number') {
    return keyMap[upper] as number
  }

  if (/^[0-9]$/.test(upper)) {
    const numKey = `Num${upper}`
    if (typeof keyMap[numKey] === 'number') return keyMap[numKey] as number
    if (typeof keyMap[upper] === 'number') return keyMap[upper] as number
  }

  const modifier = MODIFIER_ALIASES[keyStr.toLowerCase()]
  if (modifier && typeof keyMap[modifier.key] === 'number') {
    return keyMap[modifier.key] as number
  }

  return null
}
