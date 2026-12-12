import { EventEmitter } from 'node:events'
import type { UiohookKeyMap } from './hotkey/parser'

type UiohookModule = typeof import('uiohook-napi')

type UiohookKeyboardEvent = {
  type: number
  keycode: number
  time?: number
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
}

export class IOHookManager extends EventEmitter {
  private pressedKeys = new Set<number>()
  private isListening = false
  private debug = false
  private nativeModule: UiohookModule | null = null
  private modifiers: Record<string, Set<number>> = {}
  private allModifierKeys = new Set<number>()

  async start(debug = false): Promise<void> {
    if (this.isListening) return

    const nativeModule = await import('uiohook-napi')
    const keyMap = nativeModule.UiohookKey
    this.nativeModule = nativeModule
    this.modifiers = {
      SHIFT: new Set([keyMap.Shift, keyMap.ShiftRight]),
      CTRL: new Set([keyMap.Ctrl, keyMap.CtrlRight]),
      ALT: new Set([keyMap.Alt, keyMap.AltRight]),
      META: new Set([keyMap.Meta, keyMap.MetaRight]),
    }
    this.allModifierKeys = new Set(Object.values(this.modifiers).flatMap((set) => [...set]))
    this.debug = debug
    this.pressedKeys.clear()

    nativeModule.uIOhook.on('keydown', (e: UiohookKeyboardEvent) => this.handleInput(e))
    nativeModule.uIOhook.on('keyup', (e: UiohookKeyboardEvent) => this.handleInput(e))
    nativeModule.uIOhook.start()
    this.isListening = true
    if (this.debug) console.log('[IOHook] Started')
  }

  stop(): void {
    if (!this.isListening) return
    this.nativeModule?.uIOhook.stop()
    this.pressedKeys.clear()
    this.isListening = false
    if (this.debug) console.log('[IOHook] Stopped')
  }

  private handleInput(e: UiohookKeyboardEvent): void {
    // uiohook-napi keyboard event types: 4 = KeyDown, 5 = KeyUp
    if (e.type === 4) {
      this.pressedKeys.add(e.keycode)
      if (this.debug) console.log('[IOHook] KeyDown:', e.keycode, this.getKeyName(e.keycode))
      this.emit('keydown', e.keycode, e)
    } else if (e.type === 5) {
      this.pressedKeys.delete(e.keycode)
      if (this.debug) console.log('[IOHook] KeyUp:', e.keycode, this.getKeyName(e.keycode))
      this.emit('keyup', e.keycode, e)
    }
  }

  hasPressedKeys(): boolean {
    return this.pressedKeys.size > 0
  }

  isPressed(modifiers: string[], key: number, exact = true): boolean {
    if (!this.pressedKeys.has(key)) return false
    if (modifiers.some((mod) => !this.hasModifier(mod))) return false

    // Once PTT is latched, only releasing a required key ends the hold.
    if (!exact) return true

    const requiredModifierKeys = this.getRequiredModifierKeys(modifiers)
    const isBareModifierHotkey = modifiers.length === 0 && this.allModifierKeys.has(key)

    for (const pressedKey of this.pressedKeys) {
      if (pressedKey === key) continue
      if (this.allModifierKeys.has(pressedKey)) {
        if (!requiredModifierKeys.has(pressedKey)) return false
      } else if (isBareModifierHotkey) {
        return false
      }
    }

    return true
  }

  // Restrict diagnostic output to the configured key and modifier states.
  // Never expose ordinary keys typed into another application.
  getHotkeyDiagnostics(modifiers: string[], key: number, inputKey: number) {
    return {
      inputKey: inputKey === key || this.allModifierKeys.has(inputKey) ? inputKey : 'other',
      mainKeyDown: this.pressedKeys.has(key),
      requiredModifiers: Object.fromEntries(modifiers.map((mod) => [mod, this.hasModifier(mod)])),
      activeModifiers: Object.keys(this.modifiers).filter((mod) => this.hasModifier(mod)),
    }
  }

  private getRequiredModifierKeys(modifiers: string[]): Set<number> {
    const keys = new Set<number>()
    for (const mod of modifiers) {
      const modSet = this.modifiers[mod.toUpperCase()]
      if (modSet) for (const k of modSet) keys.add(k)
    }
    return keys
  }

  private hasModifier(mod: string): boolean {
    const modSet = this.modifiers[mod.toUpperCase()]
    if (!modSet) return false
    for (const key of modSet) {
      if (this.pressedKeys.has(key)) return true
    }
    return false
  }

  getKeyMap(): UiohookKeyMap {
    if (!this.nativeModule) throw new Error('uiohook has not been started')
    return this.nativeModule.UiohookKey
  }

  private getKeyName(keycode: number): string | undefined {
    if (!this.nativeModule) return undefined
    return Object.entries(this.nativeModule.UiohookKey).find(([, value]) => value === keycode)?.[0]
  }
}

export const ioHookManager = new IOHookManager()
