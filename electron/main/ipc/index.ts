import {
  initConfigHandlers,
  registerConfigHandlers,
  type ConfigHandlersDeps,
} from './config-handlers'
import { registerHistoryHandlers } from './history-handlers'
import { registerLogHandlers } from './log-handlers'
import {
  initOverlayHandlers,
  registerOverlayHandlers,
  type OverlayHandlersDeps,
} from './overlay-handlers'
import { registerPlatformHandlers } from './platform-handlers'
import {
  initSessionHandlers,
  registerSessionHandlers,
  type SessionHandlersDeps,
} from './session-handlers'
import { registerUpdaterHandlers } from './updater-handlers'

export type IPCHandlersDeps = {
  config: ConfigHandlersDeps
  session: SessionHandlersDeps
  overlay: OverlayHandlersDeps
}

export function initIPCHandlers(deps: IPCHandlersDeps): void {
  initConfigHandlers(deps.config)
  initSessionHandlers(deps.session)
  initOverlayHandlers(deps.overlay)
}

export function registerAllIPCHandlers(): void {
  registerConfigHandlers()
  registerSessionHandlers()
  registerHistoryHandlers()
  registerLogHandlers()
  registerUpdaterHandlers()
  registerOverlayHandlers()
  registerPlatformHandlers()
  console.log('[IPC] All handlers registered across 7 modules')
}
