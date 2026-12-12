import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  IPC_CHANNELS,
  type AppConfig,
  type ASRModelKey,
  type AudioChunkPayload,
  type ConfigSecretRequest,
  type HistoryPageRequest,
  type HistoryPageResult,
  type HistorySummary,
  type HostCapabilities,
  type LanguageSnapshot,
  type LinuxIntegrationStatus,
  type LLMRefineConfig,
  type LocalASRDownloadProgress,
  type LocalASRStatus,
  type LogEntryPayload,
  type LogTailOptions,
  type OverlayFrame,
  type RecordingStartPayload,
  type RecordingStopPayload,
  type RecordingStopRequest,
  type RefineConnectionResult,
  type StreamingAudioEndPayload,
  type StreamingAudioFramePayload,
  type TokenDanceAuthResult,
  type UpdateInfo,
} from '../shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const electronAPI = {
  platform: process.platform,

  // Config & ASR
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_GET),
  setConfig: (config: Partial<AppConfig>): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_SET, config),
  getConfigSecret: (request: ConfigSecretRequest): Promise<string> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_SECRET_GET, request),
  testRefineConnection: (config: LLMRefineConfig): Promise<RefineConnectionResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_REFINE_TEST, config),
  connectTokenDance: (): Promise<TokenDanceAuthResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.TOKENDANCE_AUTH_CONNECT),
  getLocalASRStatus: (): Promise<LocalASRStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.LOCAL_ASR_STATUS),
  downloadLocalASR: (): Promise<LocalASRStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.LOCAL_ASR_DOWNLOAD),
  deleteLocalASR: (): Promise<LocalASRStatus> => ipcRenderer.invoke(IPC_CHANNELS.LOCAL_ASR_DELETE),
  onLocalASRDownloadProgress: (callback: (progress: LocalASRDownloadProgress) => void) =>
    subscribe(IPC_CHANNELS.LOCAL_ASR_DOWNLOAD_PROGRESS, callback),
  getQwen3ASRStatus: (): Promise<LocalASRStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.QWEN3_ASR_STATUS),
  downloadQwen3ASR: (): Promise<LocalASRStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD),
  deleteQwen3ASR: (): Promise<LocalASRStatus> => ipcRenderer.invoke(IPC_CHANNELS.QWEN3_ASR_DELETE),
  onQwen3ASRDownloadProgress: (callback: (progress: LocalASRDownloadProgress) => void) =>
    subscribe(IPC_CHANNELS.QWEN3_ASR_DOWNLOAD_PROGRESS, callback),
  getStreamingASRStatus: (): Promise<LocalASRStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.STREAMING_ASR_STATUS),
  downloadStreamingASR: (): Promise<LocalASRStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.STREAMING_ASR_DOWNLOAD),
  deleteStreamingASR: (): Promise<LocalASRStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.STREAMING_ASR_DELETE),
  onStreamingASRDownloadProgress: (callback: (progress: LocalASRDownloadProgress) => void) =>
    subscribe(IPC_CHANNELS.STREAMING_ASR_DOWNLOAD_PROGRESS, callback),
  cancelASRDownload: (mode: ASRModelKey): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.ASR_DOWNLOAD_CANCEL, mode),
  openASRModelDirectory: (mode: ASRModelKey): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.ASR_MODEL_DIRECTORY_OPEN, mode),
  getHostCapabilities: (): Promise<HostCapabilities> =>
    ipcRenderer.invoke(IPC_CHANNELS.HOST_CAPABILITIES_GET),
  getAppLanguage: (): Promise<LanguageSnapshot> =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_LANGUAGE_GET),
  onAppLanguageChanged: (callback: (snapshot: LanguageSnapshot) => void) =>
    subscribe(IPC_CHANNELS.APP_LANGUAGE_CHANGED, callback),
  getLinuxIntegrationStatus: (): Promise<LinuxIntegrationStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.LINUX_INTEGRATION_STATUS),
  installLinuxIntegration: (): Promise<LinuxIntegrationStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.LINUX_INTEGRATION_INSTALL),
  removeLinuxIntegration: (): Promise<LinuxIntegrationStatus> =>
    ipcRenderer.invoke(IPC_CHANNELS.LINUX_INTEGRATION_REMOVE),

  // Recording session
  stopSession: (request: RecordingStopRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_STOP, request),
  getSessionStatus: (): Promise<string> => ipcRenderer.invoke(IPC_CHANNELS.SESSION_STATUS),
  cancelSession: (id: number): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.CANCEL_SESSION, id),
  onStartRecording: (callback: (payload: RecordingStartPayload) => void) =>
    subscribe(IPC_CHANNELS.SESSION_START, callback),
  onStopRecording: (callback: (payload: RecordingStopPayload) => void) =>
    subscribe(IPC_CHANNELS.SESSION_STOP, callback),
  sendAudioChunk: (payload: AudioChunkPayload) => {
    ipcRenderer.send(IPC_CHANNELS.AUDIO_DATA, payload)
  },
  sendStreamingAudioFrame: (payload: StreamingAudioFramePayload) => {
    ipcRenderer.send(IPC_CHANNELS.STREAMING_AUDIO_FRAME, payload)
  },
  sendStreamingAudioEnd: (payload: StreamingAudioEndPayload) => {
    ipcRenderer.send(IPC_CHANNELS.STREAMING_AUDIO_END, payload)
  },
  sendError: (error: string, sessionId?: string) => {
    ipcRenderer.send(IPC_CHANNELS.ERROR, error, sessionId)
  },
  recordingStopped: (sessionId: string) => {
    ipcRenderer.send(IPC_CHANNELS.RECORDING_STOPPED, sessionId)
  },
  microphoneFallback: (sessionId: string, label: string) => {
    ipcRenderer.send(IPC_CHANNELS.MICROPHONE_FALLBACK, sessionId, label)
  },
  sendAudioLevel: (level: number) => {
    ipcRenderer.send(IPC_CHANNELS.OVERLAY_AUDIO_LEVEL, level)
  },

  // Overlay HUD
  onOverlayUpdate: (callback: (frame: OverlayFrame | null) => void) => {
    const unsubscribe = subscribe(IPC_CHANNELS.OVERLAY_UPDATE, callback)
    ipcRenderer.send(IPC_CHANNELS.OVERLAY_READY)
    return unsubscribe
  },
  onAudioLevel: (callback: (level: number) => void) =>
    subscribe(IPC_CHANNELS.OVERLAY_AUDIO_LEVEL, callback),
  setOverlayBounds: (id: number, x: number, y: number, width: number, height: number) => {
    ipcRenderer.send(IPC_CHANNELS.OVERLAY_BOUNDS, id, { x, y, width, height })
  },
  setOverlayHover: (id: number, hovered: boolean) => {
    ipcRenderer.send(IPC_CHANNELS.OVERLAY_HOVER, id, hovered)
  },

  // History
  getHistory: (request: HistoryPageRequest): Promise<HistoryPageResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.HISTORY_GET, request),
  getHistorySummary: (): Promise<HistorySummary> =>
    ipcRenderer.invoke(IPC_CHANNELS.HISTORY_SUMMARY),
  clearHistory: (): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.HISTORY_CLEAR),
  deleteHistoryItem: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.HISTORY_DELETE, id),

  // Updates & project links
  checkForUpdates: (): Promise<UpdateInfo> => ipcRenderer.invoke(IPC_CHANNELS.CHECK_FOR_UPDATES),
  getUpdateStatus: (): Promise<UpdateInfo | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_UPDATE_STATUS),
  openRepository: (): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.OPEN_REPOSITORY),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.OPEN_EXTERNAL, url),

  // Logs
  getLogTail: (options?: LogTailOptions): Promise<string> =>
    ipcRenderer.invoke(IPC_CHANNELS.LOG_GET_TAIL, options),
  openLogFolder: (): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.LOG_OPEN_FOLDER),
  log: (entry: LogEntryPayload) => {
    ipcRenderer.send(IPC_CHANNELS.LOG_WRITE, entry)
  },
}

export type ElectronAPI = typeof electronAPI

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
