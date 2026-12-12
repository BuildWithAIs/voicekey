import type { HotkeyConfig } from './types'

// A dedicated global shortcut must not intercept ordinary typing, standard paste,
// or the synthetic paste used to deliver a transcript.
export function pasteHotkeyIssue({
  pasteLastKey: key,
  pttKey,
  translateKey,
  toggleSettings,
}: HotkeyConfig): 'invalidPaste' | 'pttConflict' | 'duplicate' | null {
  if (key === '') return null
  if (typeof key !== 'string' || key.length > 64) return 'invalidPaste'
  const parts = key.split('+')
  const main = parts.pop() ?? ''
  const functionKey = /^F(?:[1-9]|1\d|2[0-4])$/.test(main)
  if (
    parts.some((part) => !['Command', 'Control', 'Shift', 'Alt'].includes(part)) ||
    new Set(parts).size !== parts.length ||
    (!functionKey &&
      (!/^(?:[A-Z0-9]|Space|Enter|Tab|Up|Down|Left|Right|Home|End|PageUp|PageDown)$/.test(main) ||
        !parts.some((part) => part !== 'Shift'))) ||
    /^(?:Command|Control)\+[CVXZA]$/.test(key)
  )
    return 'invalidPaste'

  const signature = (value: string) => value.split('+').sort().join('+')
  if ([pttKey, translateKey, toggleSettings].some((other) => signature(other) === signature(key))) {
    return 'duplicate'
  }
  // A PTT subset can start capture either while building the chord or when
  // releasing one of its extra modifiers before the main key.
  if (pttKey.split('+').every((part) => parts.includes(part) || part === main)) return 'pttConflict'
  return null
}
