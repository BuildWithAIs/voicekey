import os from 'node:os'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { evaluateStreamingAsrHost } from '../../shared/host-capabilities'
import { isLLMProvider, isRecord, normalizeLLMRefineConfig } from '../../shared/llm-config'
import {
  IPC_CHANNELS,
  type AppPreferences,
  type ASRConfig,
  type ASRModelKey,
  type ConfigSecretRequest,
  type HostCapabilities,
  type HotkeyConfig,
  type LLMRefineConfig,
  type LocalASRDownloadProgress,
  type LocalASRStatus,
  type TranslationConfig,
} from '../../shared/types'
import { openASRModelInstallDir } from '../asr-model-storage'
import { isManagingASRModels, manageASRModels } from '../asr-runtime-policy'
import { isSessionBusy } from '../audio'
import { configManager } from '../config-manager'
import { hotkeyManager } from '../hotkey-manager'
import { broadcastLanguageSnapshot, getMainLanguageSnapshot, setMainLanguage } from '../i18n'
import { ioHookManager } from '../iohook-manager'
import {
  cancelLocalASRDownload,
  deleteLocalASRAssets,
  downloadLocalASRAssets,
  getLocalASRStatus,
  releaseLocalASR,
} from '../local-asr-manager'
import {
  cancelQwen3ASRDownload,
  deleteQwen3ASRAssets,
  downloadQwen3ASRAssets,
  getQwen3ASRStatus,
  releaseQwen3ASR,
} from '../qwen3-asr-manager'
import type { TextRefiner } from '../refine'
import { authorizeTokenDanceApiKey } from '../refine/tokendance-oauth'
import {
  cancelStreamingASRDownload,
  deleteStreamingASRAssets,
  downloadStreamingASRAssets,
  getStreamingASRStatus,
  releaseStreamingASR,
  warmStreamingASR,
} from '../streaming-asr-manager'
import { assertSettingsWindowSender } from './guards'

export type ConfigHandlersDeps = {
  updateAutoLaunchState: (enable: boolean) => Promise<void>
  refreshLocalizedUi: () => void
  registerGlobalHotkeys: () => Promise<void>
  getRefineService: () => TextRefiner | null
}

let pendingDownload: { mode: ASRModelKey; cancelled: boolean } | null = null
let deps: ConfigHandlersDeps

const UNAVAILABLE_HOST_CAPABILITIES: HostCapabilities = {
  available: false,
  logicalCpuCount: 0,
  memoryBytes: 0,
  meetsStreamingAsrRecommendation: true,
}

function readHostCapabilities(): HostCapabilities {
  try {
    const logicalCpuCount = os.cpus().length
    const memoryBytes = os.totalmem()
    if (
      !Number.isFinite(logicalCpuCount) ||
      logicalCpuCount <= 0 ||
      !Number.isFinite(memoryBytes) ||
      memoryBytes <= 0
    ) {
      return UNAVAILABLE_HOST_CAPABILITIES
    }
    return {
      available: true,
      ...evaluateStreamingAsrHost({ logicalCpuCount, memoryBytes }),
    }
  } catch {
    return UNAVAILABLE_HOST_CAPABILITIES
  }
}

function isConfigSecretRequest(value: unknown): value is ConfigSecretRequest {
  return isRecord(value) && value.scope === 'llm-refine' && isLLMProvider(value.provider)
}

function assertNoActiveSessionForModelManagement(): void {
  if (isSessionBusy()) {
    throw new Error('Models cannot be changed while recording is active')
  }
}

function handleModelDownload(
  event: IpcMainInvokeEvent,
  mode: ASRModelKey,
  releaseOther: () => Promise<void>,
  download: (onProgress: (progress: LocalASRDownloadProgress) => void) => Promise<LocalASRStatus>,
  progressChannel: string,
): Promise<LocalASRStatus> {
  assertSettingsWindowSender(event, 'Model download')
  assertNoActiveSessionForModelManagement()
  return manageASRModels(async () => {
    const request = { mode, cancelled: false }
    pendingDownload = request
    try {
      await releaseOther()
      if (request.cancelled) throw new Error('Download cancelled')
      const firstInstall =
        !getLocalASRStatus().ready && !getQwen3ASRStatus().ready && !getStreamingASRStatus().ready
      const status = await download((progress) => {
        if (!event.sender.isDestroyed()) event.sender.send(progressChannel, progress)
      })
      // The settings page may have closed while the first model was downloading.
      // Only replace the unconfigured legacy default, never an explicit selection.
      if (firstInstall && !request.cancelled && status.ready && mode !== 'classic') {
        const current = configManager.getASRConfig()
        if (!current.streamingEnabled && current.classicModel === 'sensevoice') {
          configManager.setASRConfig(
            mode === 'streaming' ? { streamingEnabled: true } : { classicModel: 'qwen3-asr' },
          )
        }
      }
      return status
    } finally {
      if (pendingDownload === request) pendingDownload = null
    }
  })
}

export function initConfigHandlers(dependencies: ConfigHandlersDeps): void {
  deps = dependencies
}

export function registerConfigHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.CONFIG_GET, () => configManager.getConfig())

  ipcMain.handle(IPC_CHANNELS.CONFIG_SECRET_GET, (event, request: unknown) => {
    assertSettingsWindowSender(event, 'Saved API key access')
    if (!isConfigSecretRequest(request)) throw new Error('Invalid saved API key request')
    return configManager.getConfigSecret(request)
  })

  ipcMain.handle(IPC_CHANNELS.APP_LANGUAGE_GET, () => getMainLanguageSnapshot())

  ipcMain.handle(
    IPC_CHANNELS.CONFIG_SET,
    async (
      event,
      config: {
        userDictionary?: string[]
        app?: Partial<AppPreferences>
        asr?: Partial<ASRConfig>
        llmRefine?: Partial<LLMRefineConfig>
        hotkey?: Partial<HotkeyConfig>
        translation?: Partial<TranslationConfig>
      },
    ) => {
      if (!isRecord(config)) {
        console.error('[IPC:Config] Ignoring malformed CONFIG_SET payload')
        return
      }

      // Validate before applying any other section of this config patch.
      if ('hotkey' in config) assertSettingsWindowSender(event, 'Shortcut settings')
      if ('userDictionary' in config) {
        configManager.setUserDictionary(config.userDictionary)
      }

      let shouldReregisterHotkeys = false

      if (isRecord(config.app)) {
        configManager.setAppConfig(config.app)
        if (typeof config.app.autoLaunch === 'boolean') {
          await deps.updateAutoLaunchState(config.app.autoLaunch)
        }
        if (typeof config.app.language === 'string' && config.app.language) {
          await setMainLanguage(config.app.language)
          broadcastLanguageSnapshot()
        }
        deps.refreshLocalizedUi()
      }

      if (isRecord(config.asr)) {
        const previousAsr = configManager.getASRConfig()
        const wasStreaming = previousAsr.streamingEnabled ?? false
        const previousClassicModel = previousAsr.classicModel ?? 'sensevoice'
        configManager.setASRConfig(config.asr)
        const nextAsr = configManager.getASRConfig()
        const isStreaming = nextAsr.streamingEnabled ?? false
        const nextClassicModel = nextAsr.classicModel ?? 'sensevoice'
        if (wasStreaming !== isStreaming || previousClassicModel !== nextClassicModel) {
          if (isSessionBusy() || isManagingASRModels()) {
            console.warn(
              '[ASR] Recognition mode changed during an active session; current worker will follow its normal idle lifecycle',
            )
          } else if (isStreaming) {
            await releaseLocalASR()
            if (getStreamingASRStatus().ready) {
              void warmStreamingASR().catch((error: unknown) => {
                console.error(
                  '[ASR:Streaming] Failed to warm recognizer after enabling realtime mode:',
                  error instanceof Error ? error.message : error,
                )
              })
            }
          } else if (nextClassicModel === 'qwen3-asr') {
            await Promise.all([releaseLocalASR(), releaseStreamingASR()])
          } else {
            await Promise.all([releaseQwen3ASR(), releaseStreamingASR()])
          }
        }
      }

      if (isRecord(config.llmRefine)) {
        const wasEnabled = configManager.isDictationProcessingEnabled()
        configManager.setLLMRefineConfig(config.llmRefine)
        if (!wasEnabled && configManager.isDictationProcessingEnabled()) {
          void deps.getRefineService()?.refreshRemoteGlossary()
        }
      }

      if (isRecord(config.hotkey)) {
        configManager.setHotkeyConfig(config.hotkey)
        shouldReregisterHotkeys = true
      }

      if (isRecord(config.translation)) {
        const wasEnabled = configManager.getTranslationConfig().enabled
        configManager.setTranslationConfig(config.translation)
        if (wasEnabled !== configManager.getTranslationConfig().enabled) {
          shouldReregisterHotkeys = true
        }
      }

      if (shouldReregisterHotkeys) {
        hotkeyManager.unregisterAll()
        ioHookManager.removeAllListeners('keydown')
        ioHookManager.removeAllListeners('keyup')
        await deps.registerGlobalHotkeys()
        console.log('[IPC:Config] Hotkeys re-registered after config update')
      }
    },
  )

  ipcMain.handle(IPC_CHANNELS.CONFIG_REFINE_TEST, async (_event, config: LLMRefineConfig) => {
    const refineService = deps.getRefineService()
    if (!refineService) return { ok: false, message: 'Text refinement service is unavailable' }
    if (!isRecord(config)) return { ok: false, message: 'Text refinement config is required' }
    return refineService.testConnection(
      configManager.resolveLLMRefineConfig(normalizeLLMRefineConfig(config)),
    )
  })

  ipcMain.handle(IPC_CHANNELS.TOKENDANCE_AUTH_CONNECT, async (event) => {
    assertSettingsWindowSender(event, 'TokenDance authorization')
    try {
      const apiKey = await authorizeTokenDanceApiKey()
      const current = configManager.getLLMRefineConfig()
      configManager.setLLMRefineConfig({ tokendance: { ...current.tokendance, apiKey } })
      return { ok: true }
    } catch (error: unknown) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unknown error' }
    }
  })

  ipcMain.handle(IPC_CHANNELS.LOCAL_ASR_STATUS, () => getLocalASRStatus())
  ipcMain.handle(IPC_CHANNELS.QWEN3_ASR_STATUS, () => getQwen3ASRStatus())
  ipcMain.handle(IPC_CHANNELS.STREAMING_ASR_STATUS, () => getStreamingASRStatus())

  ipcMain.handle(IPC_CHANNELS.ASR_DOWNLOAD_CANCEL, async (event, mode: unknown) => {
    assertSettingsWindowSender(event, 'Model download cancellation')
    if (pendingDownload && pendingDownload.mode === mode) pendingDownload.cancelled = true
    if (mode === 'classic') await cancelLocalASRDownload()
    else if (mode === 'qwen3-asr') await cancelQwen3ASRDownload()
    else if (mode === 'streaming') await cancelStreamingASRDownload()
    else throw new Error('Invalid ASR mode')
  })

  ipcMain.handle(IPC_CHANNELS.LOCAL_ASR_DOWNLOAD, (event) =>
    handleModelDownload(
      event,
      'classic',
      async () => {
        await Promise.all([releaseQwen3ASR(), releaseStreamingASR()])
      },
      downloadLocalASRAssets,
      IPC_CHANNELS.LOCAL_ASR_DOWNLOAD_PROGRESS,
    ),
  )

  ipcMain.handle(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD, (event) =>
    handleModelDownload(
      event,
      'qwen3-asr',
      async () => {
        await Promise.all([releaseLocalASR(), releaseStreamingASR()])
      },
      downloadQwen3ASRAssets,
      IPC_CHANNELS.QWEN3_ASR_DOWNLOAD_PROGRESS,
    ),
  )

  ipcMain.handle(IPC_CHANNELS.STREAMING_ASR_DOWNLOAD, (event) =>
    handleModelDownload(
      event,
      'streaming',
      async () => {
        await Promise.all([releaseLocalASR(), releaseQwen3ASR()])
      },
      downloadStreamingASRAssets,
      IPC_CHANNELS.STREAMING_ASR_DOWNLOAD_PROGRESS,
    ),
  )

  ipcMain.handle(IPC_CHANNELS.LOCAL_ASR_DELETE, (event) => {
    assertSettingsWindowSender(event, 'Local ASR model deletion')
    assertNoActiveSessionForModelManagement()
    return manageASRModels(async () => {
      const status = await deleteLocalASRAssets()
      if (configManager.getASRConfig().classicModel !== 'qwen3-asr' && getQwen3ASRStatus().ready) {
        configManager.setASRConfig({ classicModel: 'qwen3-asr' })
      }
      return status
    })
  })

  ipcMain.handle(IPC_CHANNELS.QWEN3_ASR_DELETE, (event) => {
    assertSettingsWindowSender(event, 'Qwen3 ASR model deletion')
    assertNoActiveSessionForModelManagement()
    return manageASRModels(async () => {
      const status = await deleteQwen3ASRAssets()
      if (configManager.getASRConfig().classicModel === 'qwen3-asr' && getLocalASRStatus().ready) {
        configManager.setASRConfig({ classicModel: 'sensevoice' })
      }
      return status
    })
  })

  ipcMain.handle(IPC_CHANNELS.STREAMING_ASR_DELETE, (event) => {
    assertSettingsWindowSender(event, 'Streaming ASR model deletion')
    assertNoActiveSessionForModelManagement()
    return manageASRModels(async () => {
      const status = await deleteStreamingASRAssets()
      if (configManager.getASRConfig().streamingEnabled) {
        configManager.setASRConfig({ streamingEnabled: false })
      }
      return status
    })
  })

  ipcMain.handle(IPC_CHANNELS.ASR_MODEL_DIRECTORY_OPEN, async (event, mode: unknown) => {
    assertSettingsWindowSender(event, 'ASR model directory access')
    if (mode !== 'classic' && mode !== 'qwen3-asr' && mode !== 'streaming') {
      throw new Error('Invalid ASR model directory type')
    }
    await openASRModelInstallDir(mode)
  })

  ipcMain.handle(IPC_CHANNELS.HOST_CAPABILITIES_GET, () => readHostCapabilities())
}
