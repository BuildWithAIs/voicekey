import { app, Menu, nativeImage, Tray } from 'electron'
import path from 'node:path'
import { getVitePublic } from '../env'
import { t } from '../i18n'
import { pasteLastDictation } from '../hotkey/paste-last'
import { createSettingsWindow, updateSettingsWindowTitle } from '../window'

let tray: Tray | null = null

function refreshTray(): void {
  if (!tray || tray.isDestroyed()) return
  tray.setToolTip(t('tray.tooltip'))
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('hotkey.pasteLastLabel'), click: () => void pasteLastDictation() },
      { type: 'separator' },
      { label: t('tray.settings'), click: () => createSettingsWindow() },
      { type: 'separator' },
      { label: t('tray.quit'), click: () => app.quit() },
    ]),
  )
}

export function refreshLocalizedUi(): void {
  refreshTray()
  updateSettingsWindowTitle()
}

export function createTray(): Tray {
  if (tray && !tray.isDestroyed()) return tray

  const icon = nativeImage.createFromPath(path.join(getVitePublic(), 'tray-icon.png'))
  icon.setTemplateImage(true)

  tray = new Tray(icon)
  refreshTray()
  tray.on('double-click', () => createSettingsWindow())
  return tray
}
