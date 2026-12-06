import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { getBackgroundWindow } from '../window/background'
import { getSettingsWindow } from '../window/settings'

export function assertSettingsWindowSender(event: IpcMainInvokeEvent, action: string): void {
  const settingsWindow = getSettingsWindow()
  if (!settingsWindow || settingsWindow.webContents !== event.sender) {
    throw new Error(`${action} is only available from the settings window`)
  }
}

export function isFromBackgroundWindow(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return event.sender === getBackgroundWindow()?.webContents
}
