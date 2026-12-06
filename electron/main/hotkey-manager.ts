import { globalShortcut } from 'electron'

export class HotkeyManager {
  private registered = new Set<string>()

  register(accelerator: string, callback: () => void): boolean {
    if (this.registered.has(accelerator)) {
      console.warn(`Hotkey ${accelerator} already registered`)
      return false
    }

    try {
      const success = globalShortcut.register(accelerator, callback)
      if (success) {
        this.registered.add(accelerator)
        console.log(`Hotkey registered: ${accelerator}`)
      } else {
        console.error(`Failed to register hotkey: ${accelerator}`)
      }
      return success
    } catch (error) {
      console.error(`Error registering hotkey ${accelerator}:`, error)
      return false
    }
  }

  unregisterAll(): void {
    globalShortcut.unregisterAll()
    this.registered.clear()
    console.log('All hotkeys unregistered')
  }
}

export const hotkeyManager = new HotkeyManager()
