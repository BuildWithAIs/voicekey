import { BrowserWindow, screen } from 'electron'
import { t } from '../i18n'
import { createDefaultWebPreferences, loadRendererWindow } from './common'

let settingsWindow: BrowserWindow | null = null

const MIN_WIDTH = 600
const MIN_HEIGHT = 500

export function createSettingsWindow(): BrowserWindow | void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus()
    return
  }

  const workArea = screen.getPrimaryDisplay().workArea

  settingsWindow = new BrowserWindow({
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: workArea.height,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    title: t('window.settingsTitle'),
    ...(process.platform !== 'linux'
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 20, y: 20 },
          vibrancy: 'sidebar' as const,
          backgroundColor: '#00000000',
        }
      : {
          backgroundColor: '#111827',
        }),
    webPreferences: createDefaultWebPreferences(),
  })

  settingsWindow.once('ready-to-show', () => {
    if (!settingsWindow || settingsWindow.isDestroyed()) return
    settingsWindow.setBounds(screen.getPrimaryDisplay().workArea)
    settingsWindow.maximize()
    settingsWindow.show()
    settingsWindow.focus()
  })

  loadRendererWindow(settingsWindow, '/settings', true)

  settingsWindow.on('closed', () => {
    settingsWindow = null
  })

  return settingsWindow
}

export function getSettingsWindow(): BrowserWindow | null {
  return settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : null
}

export function updateSettingsWindowTitle(): void {
  getSettingsWindow()?.setTitle(t('window.settingsTitle'))
}

export function focusSettingsWindow(): void {
  getSettingsWindow()?.focus()
}
