import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/types'
import { configManager } from '../config-manager'
import { hyprlandIntegration } from '../platform/hyprland-integration'
import { assertSettingsWindowSender } from './guards'

function getIntegrationConfig() {
  return {
    hotkeys: configManager.getHotkeyConfig(),
    translationEnabled: configManager.getTranslationConfig().enabled,
  }
}

export function registerPlatformHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.LINUX_INTEGRATION_STATUS, (event) => {
    assertSettingsWindowSender(event, 'Linux integration status')
    const { hotkeys, translationEnabled } = getIntegrationConfig()
    return hyprlandIntegration.getStatus(hotkeys, translationEnabled)
  })

  ipcMain.handle(IPC_CHANNELS.LINUX_INTEGRATION_INSTALL, (event) => {
    assertSettingsWindowSender(event, 'Linux integration installation')
    const { hotkeys, translationEnabled } = getIntegrationConfig()
    return hyprlandIntegration.install(hotkeys, translationEnabled)
  })

  ipcMain.handle(IPC_CHANNELS.LINUX_INTEGRATION_REMOVE, (event) => {
    assertSettingsWindowSender(event, 'Linux integration removal')
    const { hotkeys, translationEnabled } = getIntegrationConfig()
    return hyprlandIntegration.remove(hotkeys, translationEnabled)
  })
}
