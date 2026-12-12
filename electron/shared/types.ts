import type { AppLanguage, LanguageSetting } from './i18n'

export interface VoiceSession {
  id: string
  startTime: Date
  status: 'recording' | 'processing' | 'completed' | 'error'
  transcription?: string
  error?: string
  duration?: number
  asrMode?: ASRMode
  classicModel?: ClassicASRModel
  lowVolumeMode?: boolean
}

export type ASRMode = 'classic' | 'streaming'
export type ClassicASRModel = 'sensevoice' | 'qwen3-asr'
export type ASRModelKey = 'qwen3-asr' | 'classic' | 'streaming'

export interface ASRConfig {
  lowVolumeMode?: boolean
  microphoneDeviceId?: string
  microphoneDeviceLabel?: string
  streamingEnabled?: boolean
  classicModel?: ClassicASRModel
}

export type LocalASRDownloadPhase = 'model' | 'verify' | 'initialize'

export interface LocalASRDownloadProgress {
  phase: LocalASRDownloadPhase
  receivedBytes: number
  totalBytes?: number
  percent?: number
}

export interface LocalASRStatus {
  supported: boolean
  ready: boolean
  downloading: boolean
  runtimeState?: 'unloaded' | 'loading' | 'ready'
  hasFiles?: boolean
  modelName: string
  installDir: string
  storageDir: string
  modelPath?: string
  missing: string[]
  downloadSizeBytes: number
  progress?: LocalASRDownloadProgress
  error?: string
}

export interface HostCapabilities {
  available: boolean
  logicalCpuCount: number
  memoryBytes: number
  meetsStreamingAsrRecommendation: boolean
}

export type LLMProvider =
  'openai' | 'anthropic' | 'deepseek' | 'openrouter' | 'tokendance' | 'custom-compatible'

export type OpenAIModel = typeof import('./constants').LLM_PROVIDERS.DEFAULT_OPENAI_MODEL

export type AnthropicModel = typeof import('./constants').LLM_PROVIDERS.DEFAULT_ANTHROPIC_MODEL

export type DeepSeekModel = (typeof import('./constants').LLM_PROVIDERS.DEEPSEEK_MODELS)[number]

export type OpenRouterModel =
  (typeof import('./constants').LLM_PROVIDERS.OPENROUTER_MODELS)[number]['id']

export type TokenDanceModel =
  (typeof import('./constants').LLM_PROVIDERS.TOKENDANCE_MODELS)[number]['id']

export interface BuiltInLLMProviderConfig<M extends string = string> {
  apiKey: string
  model: M
}

export type OpenAIConfig = BuiltInLLMProviderConfig<OpenAIModel>
export type AnthropicConfig = BuiltInLLMProviderConfig<AnthropicModel>
export type DeepSeekConfig = BuiltInLLMProviderConfig<DeepSeekModel>
export type OpenRouterConfig = BuiltInLLMProviderConfig<OpenRouterModel>
export type TokenDanceConfig = BuiltInLLMProviderConfig<TokenDanceModel>

export interface CustomCompatibleLLMConfig {
  endpoint: string
  model: string
  apiKey: string
}

export interface LLMRefineConfig {
  enabled: boolean
  provider: LLMProvider
  endpoint: string
  model: string
  apiKey: string
  /** Independently enables cleanup and translation of dictation into TranslationConfig.targetLanguage. */
  translateOutput: boolean
  openai: OpenAIConfig
  anthropic: AnthropicConfig
  deepseek: DeepSeekConfig
  openrouter: OpenRouterConfig
  tokendance: TokenDanceConfig
  custom: CustomCompatibleLLMConfig
}

export interface TranslationConfig {
  enabled: boolean
  /** Shared target language used by both selected-text translation and refine output translation. */
  targetLanguage: string
}

export interface HotkeyConfig {
  pttKey: string
  /** Empty disables the global shortcut. The tray action remains available. */
  pasteLastKey: string
  toggleSettings: string
  translateKey: string
}

export interface AppPreferences {
  language: LanguageSetting
  autoLaunch?: boolean
}

export interface LanguageSnapshot {
  setting: LanguageSetting
  resolved: AppLanguage
  locale: string
}

export interface AppConfig {
  userDictionary?: string[]
  app: AppPreferences
  asr: ASRConfig
  llmRefine: LLMRefineConfig
  hotkey: HotkeyConfig
  translation: TranslationConfig
}

export type LinuxDesktopSession = 'omarchy' | 'hyprland' | 'wayland' | 'x11' | 'other'

export interface LinuxIntegrationStatus {
  supported: boolean
  available: boolean
  installed: boolean
  connected: boolean
  needsRepair: boolean
  session: LinuxDesktopSession
  configPath: string
  backupPath: string
  conflicts: string[]
  error?: string
}

export interface ConfigSecretRequest {
  scope: 'llm-refine'
  provider: LLMProvider
}

export interface HistoryItem {
  id: string
  text: string
  timestamp: number
  duration?: number
}

export interface HistoryCursor {
  timestamp: number
  sequence: number
}

export interface HistoryPageRequest {
  query: string
  sort: 'newest' | 'oldest'
  cursor?: HistoryCursor
}

export interface HistoryPageResult {
  items: HistoryItem[]
  nextCursor?: HistoryCursor
  total: number
  totalAll: number
}

export interface HistoryDay {
  sessions: number
  dateKey: string
  characters: number
  durationMs: number
}

export interface HistorySummary {
  totalCharacters: number
  totalAudioMs: number
  recentCharacters: number
  recentAudioMs: number
  todaySessions: number
  todayDuration: number
  todayCharacters: number
  activeDays: number
  peakDayCharacters: number
  peakDayKey: string | null
  days: HistoryDay[]
}

export interface UpdateInfo {
  hasUpdate: boolean
  latestVersion: string
  releaseUrl: string
  releaseNotes: string
  error?: string
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogEntryPayload {
  level: LogLevel
  message: string
  scope?: string
  data?: unknown
}

export interface LogTailOptions {
  maxBytes?: number
}

export interface RefineConnectionResult {
  ok: boolean
  message?: string
}

export interface TokenDanceAuthResult {
  ok: boolean
  message?: string
}

export interface RecordingStartPayload {
  sessionId: string
  microphoneDeviceId?: string
  asrMode: ASRMode
  lowVolumeMode?: boolean
}

export interface RecordingStopPayload {
  sessionId: string
  cancel?: boolean
}

export interface RecordingStopRequest {
  sessionId: string
  reason: 'microphone-ended' | 'duration-limit'
}

export interface AudioChunkPayload {
  sessionId: string
  chunkIndex: number
  isFinal: boolean
  mimeType: string
  buffer: ArrayBuffer
}

export interface StreamingAudioFramePayload {
  sessionId: string
  sequence: number
  sampleRate: number
  buffer: ArrayBuffer
}

export interface StreamingAudioEndPayload {
  sessionId: string
  sequence: number
}

export const IPC_CHANNELS = {
  CONFIG_GET: 'config:get',
  CONFIG_SET: 'config:set',
  CONFIG_SECRET_GET: 'config:secret:get',
  CONFIG_REFINE_TEST: 'config:refine:test',
  TOKENDANCE_AUTH_CONNECT: 'tokendance:auth:connect',
  LOCAL_ASR_STATUS: 'local-asr:status',
  LOCAL_ASR_DOWNLOAD: 'local-asr:download',
  LOCAL_ASR_DELETE: 'local-asr:delete',
  LOCAL_ASR_DOWNLOAD_PROGRESS: 'local-asr:download-progress',
  QWEN3_ASR_STATUS: 'qwen3-asr:status',
  QWEN3_ASR_DOWNLOAD: 'qwen3-asr:download',
  QWEN3_ASR_DELETE: 'qwen3-asr:delete',
  QWEN3_ASR_DOWNLOAD_PROGRESS: 'qwen3-asr:download-progress',
  STREAMING_ASR_STATUS: 'streaming-asr:status',
  STREAMING_ASR_DOWNLOAD: 'streaming-asr:download',
  STREAMING_ASR_DELETE: 'streaming-asr:delete',
  STREAMING_ASR_DOWNLOAD_PROGRESS: 'streaming-asr:download-progress',
  ASR_DOWNLOAD_CANCEL: 'asr:download-cancel',
  RECORDING_STOPPED: 'recording:stopped',
  MICROPHONE_FALLBACK: 'recording:microphone-fallback',
  ASR_MODEL_DIRECTORY_OPEN: 'asr-model-directory:open',
  HOST_CAPABILITIES_GET: 'host-capabilities:get',
  APP_LANGUAGE_GET: 'app:language:get',
  APP_LANGUAGE_CHANGED: 'app:language:changed',
  LINUX_INTEGRATION_STATUS: 'linux-integration:status',
  LINUX_INTEGRATION_INSTALL: 'linux-integration:install',
  LINUX_INTEGRATION_REMOVE: 'linux-integration:remove',

  SESSION_START: 'session:start',
  SESSION_STOP: 'session:stop',
  SESSION_STATUS: 'session:status',
  AUDIO_DATA: 'audio:data',
  STREAMING_AUDIO_FRAME: 'streaming-audio:frame',
  STREAMING_AUDIO_END: 'streaming-audio:end',
  ERROR: 'error',

  OVERLAY_UPDATE: 'overlay:update',
  OVERLAY_AUDIO_LEVEL: 'overlay:audio-level',
  OVERLAY_READY: 'overlay:ready',
  OVERLAY_HOVER: 'overlay:hover',
  OVERLAY_BOUNDS: 'overlay:bounds',

  HISTORY_GET: 'history:get',
  HISTORY_SUMMARY: 'history:summary',
  HISTORY_CLEAR: 'history:clear',
  HISTORY_DELETE: 'history:delete',

  CHECK_FOR_UPDATES: 'update:check',
  GET_UPDATE_STATUS: 'update:get-status',
  OPEN_EXTERNAL: 'app:open-external',
  OPEN_REPOSITORY: 'app:open-repository',

  CANCEL_SESSION: 'session:cancel',

  LOG_GET_TAIL: 'log:get-tail',
  LOG_OPEN_FOLDER: 'log:open-folder',
  LOG_WRITE: 'log:write',
} as const

export type OverlayStatus = 'recording' | 'processing' | 'success' | 'error'
export type OverlayProcessingStage = 'transcribing' | 'refining' | 'translating'

export interface OverlayFrame extends OverlayState {
  id: number
  startedAt: number
}

export interface OverlayState {
  status: OverlayStatus
  message?: string
  processingStage?: OverlayProcessingStage
  processingTotalStages?: 1 | 2
  transcript?: string
}
