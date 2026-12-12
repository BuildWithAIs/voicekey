import { app, BrowserWindow, Menu, nativeImage } from 'electron'
import path from 'node:path'
import { removeLegacyStreamingASRInstallDirs } from './asr-model-storage'
import {
  getCurrentSession,
  handleAudioChunk,
  handleBackgroundRendererGone,
  handleCancelSession,
  handleStopRecording,
  handleStreamingAudioEnd,
  handleStreamingAudioFrame,
  initProcessor,
} from './audio'
import { configManager } from './config-manager'
import { getVitePublic, initEnv, VITE_DEV_SERVER_URL } from './env'
import { historyManager } from './history-manager'
import { registerGlobalHotkeys } from './hotkey'
import { hotkeyManager } from './hotkey-manager'
import {
  broadcastLanguageSnapshot,
  initMainI18n,
  sendLanguageSnapshotToWindow,
  syncSystemLocaleIfNeeded,
  t,
} from './i18n'
import { ioHookManager } from './iohook-manager'
import { initIPCHandlers, registerAllIPCHandlers } from './ipc'
import { initializeLogger } from './logger'
import { showNotification } from './notification'
import { hyprlandIntegration } from './platform/hyprland-integration'
import {
  resolveLinuxAutoLaunchExecutable,
  updateLinuxAutoLaunch,
} from './platform/linux-auto-launch'
import { RefineService } from './refine'
import { getStreamingASRStatus, warmStreamingASR } from './streaming-asr-manager'
import { textInjector } from './text-injector'
import { translator } from './translation/translator'
import { createTray, refreshLocalizedUi } from './tray'
import { UpdaterManager } from './updater-manager'
import {
  createBackgroundWindow,
  createSettingsWindow,
  focusSettingsWindow,
  getSettingsWindow,
  setBackgroundWindowCrashHandler,
} from './window'

let refineService: RefineService | null = null
const STARTUP_HIDDEN_ARG = '--startup-hidden'

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto')
  app.commandLine.appendSwitch('class', 'voice-key')
  if ('setDesktopName' in app && typeof app.setDesktopName === 'function') {
    app.setDesktopName('voice-key.desktop')
  }
}

async function updateAutoLaunchState(enable: boolean): Promise<void> {
  console.log(`[Main] Updating auto-launch state: ${enable}`)

  // Development runs use the generic Electron executable. Registering it as a login item
  // launches Electron without an app path on the next sign-in.
  if (!app.isPackaged) {
    console.log('[Main] Skipping auto-launch registration for an unpackaged app')
    return
  }

  if (process.platform === 'win32') {
    app.setLoginItemSettings({
      openAtLogin: enable,
      path: process.execPath,
      args: [STARTUP_HIDDEN_ARG],
    })
    return
  }

  if (process.platform === 'linux') {
    await updateLinuxAutoLaunch({
      enable,
      homeDir: app.getPath('home'),
      executablePath: resolveLinuxAutoLaunchExecutable(process.execPath),
      configHome: process.env.XDG_CONFIG_HOME,
    })
    return
  }

  app.setLoginItemSettings({ openAtLogin: enable })
}

function isSilentStartupLaunch(): boolean {
  if (process.platform === 'win32' || process.platform === 'linux') {
    return process.argv.includes(STARTUP_HIDDEN_ARG)
  }
  if (process.platform === 'darwin') {
    return app.getLoginItemSettings().wasOpenedAtLogin
  }
  return false
}

function willProcessDictation(): boolean {
  return Boolean(refineService?.isEnabled() && refineService.hasValidConfig())
}

function registerHotkeys(): Promise<void> {
  return registerGlobalHotkeys({ getWillProcessDictation: willProcessDictation })
}

function initMacOSPlatform(): void {
  if (process.platform !== 'darwin') return
  app.setName(t('app.name'))
  const dockIconPath = path.join(getVitePublic(), 'voice-key-icon-1024-v3.png')
  const dockIcon = nativeImage.createFromPath(dockIconPath)
  if (!dockIcon.isEmpty()) {
    app.dock?.setIcon(dockIcon)
  } else {
    console.warn('[Main] Dock icon not found, keeping default:', dockIconPath)
  }

  void textInjector.checkPermissions().then((result) => {
    if (!result.hasPermission && result.message) {
      showNotification(t('notification.permissionTitle'), result.message)
    }
  })
}

app.whenReady().then(async () => {
  initEnv()
  initializeLogger()
  historyManager.initialize(app.getPath('userData'))

  try {
    removeLegacyStreamingASRInstallDirs()
  } catch (error) {
    console.warn(
      '[ASR] Failed to remove retired streaming model assets; cleanup will retry next launch:',
      error instanceof Error ? error.message : error,
    )
  }

  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)

  const appConfig = configManager.getAppConfig()
  await initMainI18n(appConfig.language)

  const historyMode = historyManager.storageMode()
  if (historyMode !== 'sqlite') {
    showNotification(
      t('history.storageWarningTitle'),
      t(
        historyMode === 'legacy'
          ? 'history.storageFallbackMessage'
          : 'history.storageUnavailableMessage',
      ),
    )
  }

  app.on('browser-window-focus', () => {
    void syncSystemLocaleIfNeeded().then((changed) => {
      if (!changed) return
      broadcastLanguageSnapshot()
      refreshLocalizedUi()
    })
  })
  app.on('browser-window-created', (_event, window) => {
    window.webContents.on('did-finish-load', () => sendLanguageSnapshotToWindow(window))
  })

  await updateAutoLaunchState(appConfig.autoLaunch ?? false).catch((error: unknown) => {
    console.error('[Main] Failed to update auto-launch state:', error)
  })

  refineService = new RefineService({
    getRefineConfig: () => configManager.getLLMRefineConfig(),
    getUserDictionary: () => configManager.getUserDictionary(),
    getTargetLanguage: () => configManager.getTranslationConfig().targetLanguage,
  })
  if (configManager.isDictationProcessingEnabled()) {
    void refineService.refreshRemoteGlossary()
  }

  if (configManager.getASRConfig().streamingEnabled && getStreamingASRStatus().ready) {
    void warmStreamingASR().catch((error: unknown) => {
      console.error(
        '[ASR:Streaming] Failed to warm recognizer during startup:',
        error instanceof Error ? error.message : error,
      )
    })
  }

  setBackgroundWindowCrashHandler(handleBackgroundRendererGone)
  createBackgroundWindow()
  createTray()
  initProcessor({ getRefineService: () => refineService })
  initIPCHandlers({
    config: {
      updateAutoLaunchState,
      refreshLocalizedUi,
      registerGlobalHotkeys: registerHotkeys,
      getRefineService: () => refineService,
    },
    session: {
      handleStopRecording: (source) =>
        handleStopRecording({ willProcessDictation: willProcessDictation(), source }),
      handleAudioChunk,
      handleStreamingAudioFrame,
      handleStreamingAudioEnd,
      handleCancelSession: async () => {
        if (translator.isTranslating) translator.cancel()
        else await handleCancelSession()
      },
      getCurrentSession,
    },
    overlay: {
      showNotification,
      getCurrentSession,
    },
  })
  registerAllIPCHandlers()

  void UpdaterManager.checkForUpdates()
  await registerHotkeys()
  initMacOSPlatform()

  if (VITE_DEV_SERVER_URL || !isSilentStartupLaunch()) {
    createSettingsWindow()
  }
})

app.on('window-all-closed', () => {
  // Tray app stays alive when all windows are closed.
})

app.on('before-quit', () => {
  historyManager.close()
  hotkeyManager.unregisterAll()
  ioHookManager.stop()
  hyprlandIntegration.stop()
})

app.on('activate', () => {
  const settingsWin = getSettingsWindow()
  if (BrowserWindow.getAllWindows().length === 0 || !settingsWin) {
    createSettingsWindow()
  } else {
    focusSettingsWindow()
  }
})
