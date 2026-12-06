import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/types'
import { UpdaterManager } from '../updater-manager'

export function registerUpdaterHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.CHECK_FOR_UPDATES, () => UpdaterManager.checkForUpdates())
  ipcMain.handle(IPC_CHANNELS.GET_UPDATE_STATUS, () => UpdaterManager.getLastUpdateInfo())
  ipcMain.handle(IPC_CHANNELS.OPEN_EXTERNAL, (_event, url: string) => {
    UpdaterManager.openReleasePage(url)
  })
}
