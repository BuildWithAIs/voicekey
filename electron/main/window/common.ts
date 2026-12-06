import type { BrowserWindow, WebPreferences } from 'electron'
import path from 'node:path'
import { getMainDist, getRendererDist, VITE_DEV_SERVER_URL } from '../env'

export function createDefaultWebPreferences(): WebPreferences {
  return {
    preload: path.join(getMainDist(), 'preload.cjs'),
    nodeIntegration: false,
    contextIsolation: true,
  }
}

export function loadRendererWindow(
  window: BrowserWindow,
  hash?: string,
  openDevTools = false,
): void {
  if (VITE_DEV_SERVER_URL) {
    void window.loadURL(hash ? `${VITE_DEV_SERVER_URL}#${hash}` : VITE_DEV_SERVER_URL)
    if (openDevTools) window.webContents.openDevTools({ mode: 'detach' })
  } else {
    void window.loadFile(path.join(getRendererDist(), 'index.html'), hash ? { hash } : undefined)
  }
}
