import { BrowserWindow, screen } from 'electron'
import { IPC_CHANNELS, type OverlayState } from '../../shared/types'
import { createDefaultWebPreferences, loadRendererWindow } from './common'

let overlayWindow: BrowserWindow | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null

const OVERLAY_WIDTH = 448
const OVERLAY_HEIGHT = 168
const BOTTOM_MARGIN = 60

function clearHideTimer(): void {
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = null
}

function getActiveOverlay(): BrowserWindow | null {
  return overlayWindow && !overlayWindow.isDestroyed() ? overlayWindow : null
}

export function createOverlayWindow(): BrowserWindow {
  const existing = getActiveOverlay()
  if (existing) return existing

  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize

  overlayWindow = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    x: Math.round((screenWidth - OVERLAY_WIDTH) / 2),
    y: screenHeight - OVERLAY_HEIGHT - BOTTOM_MARGIN,
    frame: false,
    title: 'Voice Key Overlay',
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: createDefaultWebPreferences(),
  })

  overlayWindow.webContents.on('page-title-updated', (event) => {
    event.preventDefault()
  })
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  loadRendererWindow(overlayWindow, '/overlay')

  overlayWindow.on('closed', () => {
    overlayWindow = null
  })
  overlayWindow.on('focus', () => {
    console.warn('[Overlay] Non-focusable HUD received keyboard focus')
  })

  return overlayWindow
}

export function showOverlay(state: OverlayState, hideDelay?: number): void {
  clearHideTimer()
  console.log('[Overlay] showOverlay:', summarizeOverlayState(state))
  const win = createOverlayWindow()
  win.webContents.send(IPC_CHANNELS.OVERLAY_UPDATE, state)
  win.showInactive()
  if (hideDelay !== undefined) {
    hideTimer = setTimeout(hideOverlay, hideDelay)
  }
}

export function hideOverlay(): void {
  clearHideTimer()
  getActiveOverlay()?.hide()
}

export function updateOverlay(state: OverlayState): void {
  clearHideTimer()
  console.log('[Overlay] updateOverlay:', summarizeOverlayState(state))
  getActiveOverlay()?.webContents.send(IPC_CHANNELS.OVERLAY_UPDATE, state)
}

function summarizeOverlayState(state: OverlayState): Record<string, unknown> {
  return {
    status: state.status,
    processingStage: state.processingStage,
    processingTotalStages: state.processingTotalStages,
    transcriptLength: state.transcript?.length ?? 0,
    hasMessage: Boolean(state.message),
  }
}

export function showErrorAndHide(message: string, hideDelay = 2000): void {
  console.log(`[Overlay] showErrorAndHide: ${message}`)
  updateOverlay({ status: 'error', message })
  hideTimer = setTimeout(hideOverlay, hideDelay)
}

export function destroyOverlayWindow(): void {
  clearHideTimer()
  getActiveOverlay()?.close()
  overlayWindow = null
}

export function sendAudioLevel(level: number): void {
  getActiveOverlay()?.webContents.send(IPC_CHANNELS.OVERLAY_AUDIO_LEVEL, level)
}

export function setOverlayIgnoreMouseEvents(
  ignore: boolean,
  options?: { forward?: boolean },
): void {
  getActiveOverlay()?.setIgnoreMouseEvents(ignore, options)
}
