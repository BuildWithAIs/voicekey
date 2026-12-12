import { BrowserWindow, screen, type WebContents } from 'electron'
import { IPC_CHANNELS, type OverlayFrame, type OverlayState } from '../../shared/types'
import { createDefaultWebPreferences, loadRendererWindow } from './common'

let overlayWindow: BrowserWindow | null = null
let rendererReady = false
let frame: OverlayFrame | null = null
let nextId = 0
let hideTimer: ReturnType<typeof setTimeout> | null = null
let hideDelay: number | undefined

const OVERLAY_WIDTH = 448
const OVERLAY_HEIGHT = 168
const BOTTOM_MARGIN = 36
const SUCCESS_DURATION_MS = 800

function getOverlayPosition() {
  // Native Wayland does not expose global pointer coordinates.
  const display =
    process.platform === 'linux' && process.env.WAYLAND_DISPLAY
      ? screen.getPrimaryDisplay()
      : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const { x, y, width, height } = display.workArea
  return {
    x: x + Math.round((width - OVERLAY_WIDTH) / 2),
    y: y + Math.max(0, height - OVERLAY_HEIGHT - BOTTOM_MARGIN),
  }
}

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

  rendererReady = false
  const win = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    ...getOverlayPosition(),
    frame: false,
    title: 'Voice Key Overlay',
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    focusable: false,
    acceptFirstMouse: true,
    hasShadow: false,
    show: false,
    webPreferences: createDefaultWebPreferences(),
  })
  overlayWindow = win
  win.webContents.on('page-title-updated', (event) => event.preventDefault())
  win.webContents.on('did-start-loading', () => {
    if (overlayWindow !== win) return
    rendererReady = false
    win.hide()
  })
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.setIgnoreMouseEvents(true, { forward: true })
  win.on('closed', () => {
    if (overlayWindow !== win) return
    clearHideTimer()
    overlayWindow = null
    frame = null
    rendererReady = false
  })
  win.on('focus', () => console.warn('[Overlay] Non-focusable HUD received keyboard focus'))
  loadRendererWindow(win, '/overlay')
  return win
}

function present(win: BrowserWindow): void {
  if (!rendererReady || !frame) return
  win.webContents.send(IPC_CHANNELS.OVERLAY_UPDATE, frame)
  win.showInactive()
  if (hideDelay !== undefined) hideTimer = setTimeout(hideOverlay, hideDelay)
}

// The renderer initializes translations asynchronously. did-finish-load alone
// doesn't guarantee React has subscribed to overlay updates.
export function overlayReady(sender: WebContents): void {
  const win = getActiveOverlay()
  if (!win || win.webContents !== sender || rendererReady) return
  rendererReady = true
  clearHideTimer()
  present(win)
}

export function showOverlay(state: OverlayState, delay?: number): void {
  clearHideTimer()
  const existing = getActiveOverlay()
  const win = existing ?? createOverlayWindow()
  if (existing) {
    const { x, y } = getOverlayPosition()
    win.setPosition(x, y)
    win.setIgnoreMouseEvents(true, { forward: true })
  }
  frame = { ...state, id: ++nextId, startedAt: Date.now() }
  hideDelay = state.status === 'success' ? SUCCESS_DURATION_MS : delay
  present(win)
}

export function hideOverlay(): void {
  clearHideTimer()
  frame = null
  hideDelay = undefined
  const win = getActiveOverlay()
  if (!win) return
  win.hide()
  win.setIgnoreMouseEvents(true, { forward: true })
  if (rendererReady) win.webContents.send(IPC_CHANNELS.OVERLAY_UPDATE, null)
}

export function updateOverlay(state: OverlayState): void {
  if (!frame) return
  clearHideTimer()
  hideDelay = undefined
  frame = { ...state, id: frame.id, startedAt: frame.startedAt }
  if (rendererReady) getActiveOverlay()?.webContents.send(IPC_CHANNELS.OVERLAY_UPDATE, frame)
}

export function showErrorAndHide(message: string, delay = 3500): void {
  showOverlay({ status: 'error', message }, delay)
}

export function destroyOverlayWindow(): void {
  clearHideTimer()
  frame = null
  rendererReady = false
  getActiveOverlay()?.close()
  overlayWindow = null
}

export function sendAudioLevel(level: unknown): void {
  if (
    !rendererReady ||
    frame?.status !== 'recording' ||
    typeof level !== 'number' ||
    !Number.isFinite(level)
  )
    return
  getActiveOverlay()?.webContents.send(
    IPC_CHANNELS.OVERLAY_AUDIO_LEVEL,
    Math.max(0, Math.min(1, level)),
  )
}

export function isCurrentOverlay(sender: WebContents, id: unknown): boolean {
  return (
    rendererReady && frame !== null && frame.id === id && getActiveOverlay()?.webContents === sender
  )
}

export async function handleOverlayCancel(
  sender: WebContents,
  id: unknown,
  cancel: () => Promise<void>,
): Promise<void> {
  if (!isCurrentOverlay(sender, id)) return
  if (frame?.status === 'error' || frame?.status === 'success') {
    hideOverlay()
    return
  }
  await cancel()
}

export function setOverlayBounds(sender: WebContents, id: unknown, bounds: unknown): void {
  if (process.platform !== 'linux' || !isCurrentOverlay(sender, id)) return
  if (!bounds || typeof bounds !== 'object') return
  const { x, y, width, height } = bounds as Record<string, unknown>
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    ![x, y, width, height].every(Number.isInteger) ||
    x < 0 ||
    y < 0 ||
    width < 1 ||
    height < 1 ||
    x + width > OVERLAY_WIDTH ||
    y + height > OVERLAY_HEIGHT
  )
    return
  const win = getActiveOverlay()
  if (!win) return
  win.setShape([{ x, y, width, height }])
  win.setIgnoreMouseEvents(frame?.status === 'success')
}

export function setOverlayHover(sender: WebContents, id: unknown, hovered: unknown): void {
  // A success can appear under a stationary pointer. Never capture it or restart the timer.
  if (!isCurrentOverlay(sender, id) || typeof hovered !== 'boolean' || frame?.status === 'success')
    return
  const win = getActiveOverlay()
  if (!win) return
  if (process.platform !== 'linux') win.setIgnoreMouseEvents(!hovered, { forward: true })
  if (hideDelay === undefined) return
  // Leave time to read or scroll, with a bound even if the OS misses leave.
  clearHideTimer()
  hideTimer = setTimeout(hideOverlay, hovered ? 12000 : Math.min(1000, hideDelay))
}
