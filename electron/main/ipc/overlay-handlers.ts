import { ipcMain } from 'electron'
import { IPC_CHANNELS, type VoiceSession } from '../../shared/types'
import { failRecordingSession } from '../audio/session-manager'
import { t } from '../i18n'
import { sendAudioLevel, overlayReady, setOverlayBounds, setOverlayHover } from '../window/overlay'
import { isFromBackgroundWindow } from './guards'

const MAX_RENDERER_ERROR_LENGTH = 500

function coerceErrorMessage(error: unknown): string {
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : String(error ?? t('errors.generic'))
  return message.length > MAX_RENDERER_ERROR_LENGTH
    ? `${message.slice(0, MAX_RENDERER_ERROR_LENGTH)}…`
    : message
}

export type OverlayHandlersDeps = {
  showNotification: (title: string, body: string) => void
  getCurrentSession: () => VoiceSession | null
}

let deps: OverlayHandlersDeps

export function initOverlayHandlers(dependencies: OverlayHandlersDeps): void {
  deps = dependencies
}

export function registerOverlayHandlers(): void {
  ipcMain.on(IPC_CHANNELS.OVERLAY_READY, (event) => overlayReady(event.sender))
  ipcMain.on(IPC_CHANNELS.OVERLAY_AUDIO_LEVEL, (event, level: unknown) => {
    if (isFromBackgroundWindow(event)) sendAudioLevel(level)
  })
  ipcMain.on(IPC_CHANNELS.OVERLAY_BOUNDS, (event, id: unknown, bounds: unknown) => {
    setOverlayBounds(event.sender, id, bounds)
  })
  ipcMain.on(IPC_CHANNELS.OVERLAY_HOVER, (event, id: unknown, hovered: unknown) => {
    setOverlayHover(event.sender, id, hovered)
  })

  ipcMain.on(IPC_CHANNELS.ERROR, (event, error: unknown, sessionId: unknown) => {
    if (!isFromBackgroundWindow(event) || sessionId !== deps.getCurrentSession()?.id) return
    const message = coerceErrorMessage(error)
    console.error('[IPC:Overlay] Renderer error received:', {
      message,
      errorType: typeof error,
      status: deps.getCurrentSession()?.status,
    })
    if (typeof sessionId === 'string') failRecordingSession(sessionId, message)
    deps.showNotification(t('notification.errorTitle'), message)
  })
}
