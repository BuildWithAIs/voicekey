import { BrowserWindow } from 'electron'
import { createDefaultWebPreferences, loadRendererWindow } from './common'

let backgroundWindow: BrowserWindow | null = null
let crashHandler: (() => void) | null = null
let reloadTimer: ReturnType<typeof setTimeout> | null = null

export function setBackgroundWindowCrashHandler(handler: () => void): void {
  crashHandler = handler
}

function scheduleBackgroundWindowReload(): void {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    if (backgroundWindow && !backgroundWindow.isDestroyed()) {
      console.log('[Window] Reloading backgroundWindow after renderer crash')
      backgroundWindow.webContents.reload()
    }
  }, 1000)
}

export function createBackgroundWindow(): BrowserWindow {
  if (backgroundWindow && !backgroundWindow.isDestroyed()) {
    return backgroundWindow
  }

  backgroundWindow = new BrowserWindow({
    show: false,
    webPreferences: createDefaultWebPreferences(),
  })

  loadRendererWindow(backgroundWindow, undefined, true)

  backgroundWindow.webContents.on('did-finish-load', () => {
    console.log('[Window] backgroundWindow finished loading')
  })

  backgroundWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error('[Window] backgroundWindow failed to load:', errorCode, errorDescription)
  })

  backgroundWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return
    console.error('[Window] backgroundWindow render process gone:', details.reason)
    crashHandler?.()
    scheduleBackgroundWindowReload()
  })

  backgroundWindow.on('unresponsive', () => {
    console.error('[Window] backgroundWindow became unresponsive')
    crashHandler?.()
  })

  backgroundWindow.on('responsive', () => {
    console.log('[Window] backgroundWindow became responsive again')
  })

  backgroundWindow.on('closed', () => {
    backgroundWindow = null
  })

  return backgroundWindow
}

export function getBackgroundWindow(): BrowserWindow | null {
  return backgroundWindow && !backgroundWindow.isDestroyed() ? backgroundWindow : null
}
