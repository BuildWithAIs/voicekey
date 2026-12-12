import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Activity,
  AlertTriangle,
  AudioLines,
  Check,
  Clock3,
  ShieldCheck,
  Download,
  FolderOpen,
  HardDrive,
  Mic,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MICROPHONE_INPUT } from '@electron/shared/constants'
import { formatHostMemoryGiB } from '@electron/shared/host-capabilities'
import type {
  AppConfig,
  ASRModelKey,
  HostCapabilities,
  LocalASRDownloadProgress,
  LocalASRStatus,
} from '@electron/shared/types'
import { MicrophoneTest } from '@/components/MicrophoneTest'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { resolveMicrophoneDeviceMigration } from '../settings-config'
import { InlineFeedback, SectionCard, ToggleRow, type TestStatus } from './primitives'

const NO_MICROPHONE_SELECT_VALUE = '__no-microphones__'

type AudioInputDevice = {
  deviceId: string
  label: string
  identityLabel: string
}

type AsrModeState = {
  status: LocalASRStatus | null
  progress: LocalASRDownloadProgress | null
  downloading: boolean
  deleting: boolean
}

const EMPTY_ASR_STATE: AsrModeState = {
  status: null,
  progress: null,
  downloading: false,
  deleting: false,
}

const ASR_MODEL_ORDER: readonly ASRModelKey[] = ['qwen3-asr', 'streaming', 'classic']

const ASR_MODE_META: Record<
  ASRModelKey,
  { keyPrefix: 'qwen3Asr' | 'localAsr' | 'streamingAsr'; modelTag: string; icon: ReactNode }
> = {
  'qwen3-asr': {
    keyPrefix: 'qwen3Asr',
    modelTag: 'Qwen3-ASR-0.6B int8 · 941 MiB',
    icon: <Sparkles className="h-4 w-4" />,
  },
  streaming: {
    keyPrefix: 'streamingAsr',
    modelTag: 'X-ASR 480 ms · 586 MiB',
    icon: <Activity className="h-4 w-4" />,
  },
  classic: {
    keyPrefix: 'localAsr',
    modelTag: 'SenseVoiceSmall int8 · 229 MiB',
    icon: <HardDrive className="h-4 w-4" />,
  },
}

export function useAsrModels() {
  const [models, setModels] = useState<Record<ASRModelKey, AsrModeState>>({
    'qwen3-asr': EMPTY_ASR_STATE,
    classic: EMPTY_ASR_STATE,
    streaming: EMPTY_ASR_STATE,
  })
  const [hostCapabilities, setHostCapabilities] = useState<HostCapabilities | null>(null)

  const patchMode = useCallback(
    (mode: ASRModelKey, updater: (prev: AsrModeState) => AsrModeState) => {
      setModels((prev) => ({ ...prev, [mode]: updater(prev[mode]) }))
    },
    [],
  )

  useEffect(() => {
    const refreshMode = async (mode: ASRModelKey) => {
      try {
        const status =
          mode === 'qwen3-asr'
            ? await window.electronAPI.getQwen3ASRStatus()
            : mode === 'classic'
              ? await window.electronAPI.getLocalASRStatus()
              : await window.electronAPI.getStreamingASRStatus()
        patchMode(mode, (prev) => ({
          ...prev,
          status,
          progress: status.progress ?? null,
          downloading: status.downloading,
        }))
      } catch (error) {
        console.error(`Failed to refresh ${mode} ASR status:`, error)
      }
    }

    void refreshMode('qwen3-asr')
    void refreshMode('classic')
    void refreshMode('streaming')
    void window.electronAPI
      .getHostCapabilities()
      .then(setHostCapabilities)
      .catch((error) => console.error('Failed to load host capabilities:', error))

    const unsubQwen3 = window.electronAPI.onQwen3ASRDownloadProgress((progress) => {
      patchMode('qwen3-asr', (prev) => ({
        ...prev,
        progress,
        downloading: true,
        status: prev.status ? { ...prev.status, downloading: true, progress } : prev.status,
      }))
    })
    const unsubClassic = window.electronAPI.onLocalASRDownloadProgress((progress) => {
      patchMode('classic', (prev) => ({
        ...prev,
        progress,
        downloading: true,
        status: prev.status ? { ...prev.status, downloading: true, progress } : prev.status,
      }))
    })
    const unsubStreaming = window.electronAPI.onStreamingASRDownloadProgress((progress) => {
      patchMode('streaming', (prev) => ({
        ...prev,
        progress,
        downloading: true,
        status: prev.status ? { ...prev.status, downloading: true, progress } : prev.status,
      }))
    })

    // Poll real statuses so the UI recovers if a download finishes outside progress events.
    const timer = setInterval(() => {
      void refreshMode('qwen3-asr')
      void refreshMode('classic')
      void refreshMode('streaming')
    }, 2000)

    return () => {
      unsubQwen3()
      unsubClassic()
      unsubStreaming()
      clearInterval(timer)
    }
  }, [patchMode])

  return { models, patchMode, hostCapabilities }
}

interface AsrSectionProps {
  active: boolean
  asr: AppConfig['asr']
  isConfigLoading: boolean
  models: Record<ASRModelKey, AsrModeState>
  patchMode: (mode: ASRModelKey, updater: (prev: AsrModeState) => AsrModeState) => void
  hostCapabilities: HostCapabilities | null
  setConfig: (updater: (prev: AppConfig) => AppConfig) => void
  commitOriginalConfig: (updater: (prev: AppConfig | null) => AppConfig | null) => void
}

export function AsrSection({
  active,
  asr,
  isConfigLoading,
  models,
  patchMode,
  hostCapabilities,
  setConfig,
  commitOriginalConfig,
}: AsrSectionProps) {
  const { t } = useTranslation()
  const [asrTestStatus, setAsrTestStatus] = useState<TestStatus>(null)
  const [microphoneDevices, setMicrophoneDevices] = useState<AudioInputDevice[]>([])
  const [loadingMicrophones, setLoadingMicrophones] = useState(false)
  const [microphoneError, setMicrophoneError] = useState<string | null>(null)
  const microphoneLoadRequestIdRef = useRef(0)
  const cancelledDownloads = useRef(new Set<ASRModelKey>())

  useEffect(() => {
    setAsrTestStatus(null)
  }, [asr])

  const loadMicrophoneDevices = useCallback(async () => {
    const requestId = ++microphoneLoadRequestIdRef.current
    const isLatest = () => microphoneLoadRequestIdRef.current === requestId

    if (!navigator.mediaDevices?.enumerateDevices) {
      if (isLatest()) {
        setMicrophoneDevices([])
        setMicrophoneError(t('settings.microphone.unsupported'))
        setLoadingMicrophones(false)
      }
      return
    }

    setLoadingMicrophones(true)
    setMicrophoneError(null)
    const filterRealInputs = (list: MediaDeviceInfo[]) =>
      list.filter(
        (d) =>
          d.kind === 'audioinput' &&
          d.deviceId &&
          d.deviceId !== 'default' &&
          d.deviceId !== 'communications',
      )

    try {
      let devices = await navigator.mediaDevices.enumerateDevices()
      const hasRawInputs = devices.some((d) => d.kind === 'audioinput')
      let audioInputs = filterRealInputs(devices)

      if (hasRawInputs && (audioInputs.length === 0 || audioInputs.every((d) => !d.label))) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
          stream.getTracks().forEach((track) => track.stop())
          devices = await navigator.mediaDevices.enumerateDevices()
          audioInputs = filterRealInputs(devices)
        } catch {
          if (isLatest()) setMicrophoneError(t('settings.microphone.permissionHelp'))
        }
      }

      const seen = new Set<string>()
      const nextDevices: AudioInputDevice[] = []
      for (const device of audioInputs) {
        if (seen.has(device.deviceId)) continue
        seen.add(device.deviceId)
        nextDevices.push({
          deviceId: device.deviceId,
          identityLabel: device.label,
          label:
            device.label ||
            t('settings.microphone.deviceFallback', { index: nextDevices.length + 1 }),
        })
      }
      if (isLatest()) setMicrophoneDevices(nextDevices)
    } catch (error) {
      console.error('Failed to enumerate microphone devices:', error)
      if (isLatest()) {
        setMicrophoneDevices([])
        setMicrophoneError(t('settings.microphone.detectFailed'))
      }
    } finally {
      if (isLatest()) setLoadingMicrophones(false)
    }
  }, [t])

  useEffect(() => {
    void loadMicrophoneDevices()
    const mediaDevices = navigator.mediaDevices
    if (!mediaDevices?.addEventListener) return
    const handleDeviceChange = () => void loadMicrophoneDevices()
    mediaDevices.addEventListener('devicechange', handleDeviceChange)
    return () => {
      mediaDevices.removeEventListener('devicechange', handleDeviceChange)
      microphoneLoadRequestIdRef.current += 1
    }
  }, [loadMicrophoneDevices])

  useEffect(() => {
    if (isConfigLoading) return
    const identities = microphoneDevices.map((d) => ({
      deviceId: d.deviceId,
      label: d.identityLabel,
    }))
    const migrated = resolveMicrophoneDeviceMigration(
      asr.microphoneDeviceId ?? '',
      asr.microphoneDeviceLabel ?? '',
      identities,
    )
    if (!migrated) return

    setConfig((prev) => {
      const latest = resolveMicrophoneDeviceMigration(
        prev.asr.microphoneDeviceId ?? '',
        prev.asr.microphoneDeviceLabel ?? '',
        identities,
      )
      if (latest?.deviceId !== migrated.deviceId) return prev
      return {
        ...prev,
        asr: {
          ...prev.asr,
          microphoneDeviceId: latest.deviceId,
          microphoneDeviceLabel: latest.label,
        },
      }
    })
  }, [
    asr.microphoneDeviceId,
    asr.microphoneDeviceLabel,
    isConfigLoading,
    microphoneDevices,
    setConfig,
  ])

  const handleMicrophoneChange = (value: string) => {
    if (value === NO_MICROPHONE_SELECT_VALUE) return
    if (value === MICROPHONE_INPUT.SYSTEM_DEFAULT_ID) {
      setConfig((prev) => ({
        ...prev,
        asr: { ...prev.asr, microphoneDeviceId: '', microphoneDeviceLabel: '' },
      }))
      return
    }
    const device = microphoneDevices.find((item) => item.deviceId === value)
    setConfig((prev) => ({
      ...prev,
      asr: {
        ...prev.asr,
        microphoneDeviceId: value,
        microphoneDeviceLabel: device?.label ?? prev.asr.microphoneDeviceLabel ?? '',
      },
    }))
  }

  const handleDownload = async (mode: ASRModelKey) => {
    const keyPrefix = ASR_MODE_META[mode].keyPrefix
    cancelledDownloads.current.delete(mode)
    if (
      (mode === 'streaming' || mode === 'qwen3-asr') &&
      hostCapabilities?.available &&
      !hostCapabilities.meetsStreamingAsrRecommendation
    ) {
      const confirmed = window.confirm(
        t(`settings.${keyPrefix}.downloadConfirmWeak`, {
          cpu: hostCapabilities.logicalCpuCount,
          memory: formatHostMemoryGiB(hostCapabilities.memoryBytes),
        }),
      )
      if (!confirmed) return
    }

    patchMode(mode, (prev) => ({ ...prev, downloading: true }))
    setAsrTestStatus(null)
    try {
      const status =
        mode === 'qwen3-asr'
          ? await window.electronAPI.downloadQwen3ASR()
          : mode === 'classic'
            ? await window.electronAPI.downloadLocalASR()
            : await window.electronAPI.downloadStreamingASR()
      patchMode(mode, (prev) => ({ ...prev, status, progress: status.progress ?? null }))
      if (status.ready) {
        setAsrTestStatus({ type: 'success', message: t(`settings.${keyPrefix}.downloadComplete`) })
      }
    } catch (error) {
      if (cancelledDownloads.current.has(mode)) {
        setAsrTestStatus({ type: 'success', message: t('settings.modelStorage.cancelled') })
        return
      }
      const message = error instanceof Error ? error.message : t('common.unknownError')
      setAsrTestStatus({
        type: 'error',
        message: t(`settings.${keyPrefix}.downloadFailed`, { message }),
      })
    } finally {
      patchMode(mode, (prev) => ({ ...prev, downloading: false }))
    }
  }

  const handleCancel = async (mode: ASRModelKey) => {
    cancelledDownloads.current.add(mode)
    try {
      await window.electronAPI.cancelASRDownload(mode)
    } catch (error) {
      setAsrTestStatus({ type: 'error', message: String(error) })
    }
  }

  const handleDelete = async (mode: ASRModelKey) => {
    const keyPrefix = ASR_MODE_META[mode].keyPrefix
    if (!window.confirm(t(`settings.${keyPrefix}.deleteConfirm`))) return
    patchMode(mode, (prev) => ({ ...prev, deleting: true }))
    setAsrTestStatus(null)
    try {
      const status =
        mode === 'qwen3-asr'
          ? await window.electronAPI.deleteQwen3ASR()
          : mode === 'classic'
            ? await window.electronAPI.deleteLocalASR()
            : await window.electronAPI.deleteStreamingASR()
      patchMode(mode, (prev) => ({ ...prev, status, progress: null }))
      if (mode === 'streaming') {
        setConfig((prev) => ({ ...prev, asr: { ...prev.asr, streamingEnabled: false } }))
        commitOriginalConfig((prev) =>
          prev ? { ...prev, asr: { ...prev.asr, streamingEnabled: false } } : prev,
        )
      } else if (mode === 'qwen3-asr' && models.classic.status?.ready) {
        setConfig((prev) => ({
          ...prev,
          asr: {
            ...prev.asr,
            classicModel:
              prev.asr.classicModel === 'qwen3-asr' ? 'sensevoice' : prev.asr.classicModel,
          },
        }))
        commitOriginalConfig((prev) =>
          prev
            ? {
                ...prev,
                asr: {
                  ...prev.asr,
                  classicModel:
                    prev.asr.classicModel === 'qwen3-asr' ? 'sensevoice' : prev.asr.classicModel,
                },
              }
            : prev,
        )
      } else if (mode === 'classic' && models['qwen3-asr'].status?.ready) {
        setConfig((prev) => ({
          ...prev,
          asr: {
            ...prev.asr,
            classicModel:
              prev.asr.classicModel !== 'qwen3-asr' ? 'qwen3-asr' : prev.asr.classicModel,
          },
        }))
        commitOriginalConfig((prev) =>
          prev
            ? {
                ...prev,
                asr: {
                  ...prev.asr,
                  classicModel:
                    prev.asr.classicModel !== 'qwen3-asr' ? 'qwen3-asr' : prev.asr.classicModel,
                },
              }
            : prev,
        )
      }
      setAsrTestStatus({ type: 'success', message: t(`settings.${keyPrefix}.deleteComplete`) })
    } catch (error) {
      const message = error instanceof Error ? error.message : t('common.unknownError')
      setAsrTestStatus({
        type: 'error',
        message: t(`settings.${keyPrefix}.deleteFailed`, { message }),
      })
    } finally {
      patchMode(mode, (prev) => ({ ...prev, deleting: false }))
    }
  }

  const handleOpenDirectory = async (mode: ASRModelKey) => {
    setAsrTestStatus(null)
    try {
      await window.electronAPI.openASRModelDirectory(mode)
    } catch (error) {
      const message = error instanceof Error ? error.message : t('common.unknownError')
      setAsrTestStatus({
        type: 'error',
        message: t('settings.modelStorage.openFailed', { message }),
      })
    }
  }

  const handleSelectMode = (mode: ASRModelKey) => {
    const activeKey: ASRModelKey =
      (asr.streamingEnabled ?? false)
        ? 'streaming'
        : asr.classicModel === 'qwen3-asr'
          ? 'qwen3-asr'
          : 'classic'
    if (activeKey === mode) return
    if (!models[mode].status?.ready) {
      setAsrTestStatus({
        type: 'error',
        message: t(`settings.${ASR_MODE_META[mode].keyPrefix}.downloadBeforeEnable`),
      })
      return
    }
    setAsrTestStatus(null)
    if (mode === 'streaming') {
      setConfig((prev) => ({ ...prev, asr: { ...prev.asr, streamingEnabled: true } }))
    } else if (mode === 'qwen3-asr') {
      setConfig((prev) => ({
        ...prev,
        asr: { ...prev.asr, streamingEnabled: false, classicModel: 'qwen3-asr' },
      }))
    } else {
      setConfig((prev) => ({
        ...prev,
        asr: { ...prev.asr, streamingEnabled: false, classicModel: 'sensevoice' },
      }))
    }
  }

  const selectedMicId = asr.microphoneDeviceId?.trim() ?? ''
  const selectedMicUnavailable = Boolean(
    selectedMicId && !microphoneDevices.some((d) => d.deviceId === selectedMicId),
  )
  const streamingEnabled = asr.streamingEnabled ?? false
  const activeModelKey: ASRModelKey = streamingEnabled
    ? 'streaming'
    : asr.classicModel === 'qwen3-asr'
      ? 'qwen3-asr'
      : 'classic'
  const qwen3Ready = Boolean(models['qwen3-asr'].status?.ready)
  const anyBusy =
    models['qwen3-asr'].downloading ||
    models.classic.downloading ||
    models.streaming.downloading ||
    models['qwen3-asr'].deleting ||
    models.classic.deleting ||
    models.streaming.deleting
  const asrHealthReady = Boolean(models[activeModelKey].status?.ready)

  return (
    <>
      <SectionCard
        icon={<Mic className="size-[18px]" />}
        title={t('settings.recording')}
        aside={
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock3 className="size-3.5" />
            {t('settings.durationWarning')}
          </span>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label htmlFor="microphoneDevice">{t('settings.microphone.label')}</Label>
          <div className="flex w-full min-w-0 items-center gap-2 min-[820px]:w-[52%] min-[820px]:max-w-[360px]">
            <Select
              value={selectedMicId || MICROPHONE_INPUT.SYSTEM_DEFAULT_ID}
              onValueChange={handleMicrophoneChange}
            >
              <SelectTrigger
                id="microphoneDevice"
                className="no-drag min-w-0 flex-1 cursor-pointer"
              >
                <SelectValue placeholder={t('settings.microphone.placeholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={MICROPHONE_INPUT.SYSTEM_DEFAULT_ID}>
                  {t('settings.microphone.systemDefault')}
                </SelectItem>
                {microphoneDevices.map((device) => (
                  <SelectItem key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </SelectItem>
                ))}
                {selectedMicUnavailable ? (
                  <SelectItem value={selectedMicId}>
                    {t('settings.microphone.unavailableOption', {
                      label:
                        asr.microphoneDeviceLabel?.trim() || t('settings.microphone.unknownDevice'),
                    })}
                  </SelectItem>
                ) : null}
                {microphoneDevices.length === 0 ? (
                  <SelectItem value={NO_MICROPHONE_SELECT_VALUE} disabled>
                    {t('settings.microphone.noDevices')}
                  </SelectItem>
                ) : null}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              title={t('settings.microphone.refresh')}
              aria-label={t(
                loadingMicrophones
                  ? 'settings.microphone.detecting'
                  : 'settings.microphone.refresh',
              )}
              onClick={() => void loadMicrophoneDevices()}
              disabled={loadingMicrophones}
              className="no-drag shrink-0 cursor-pointer"
            >
              <RefreshCw className={cn('h-4 w-4', loadingMicrophones && 'animate-spin')} />
            </Button>
          </div>
          {microphoneError && (
            <p role="alert" className="w-full text-xs leading-relaxed text-destructive">
              {microphoneError}
            </p>
          )}
          {selectedMicUnavailable ? (
            <div className="flex items-start gap-2 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
              <AlertTriangle className="mt-px h-4 w-4 shrink-0 text-yellow-600 dark:text-yellow-500" />
              {t('settings.microphone.unavailableHelp')}
            </div>
          ) : null}
        </div>

        {active && <MicrophoneTest deviceId={asr.microphoneDeviceId} />}
        <div className="mt-4 border-t pt-4">
          <ToggleRow
            title={t('settings.lowVolumeMode')}
            desc={t('settings.lowVolumeModeHelp')}
            checked={asr.lowVolumeMode ?? false}
            onChange={(checked) =>
              setConfig((prev) => ({ ...prev, asr: { ...prev.asr, lowVolumeMode: checked } }))
            }
          />
        </div>
      </SectionCard>

      <SectionCard
        icon={<AudioLines className="size-[18px]" />}
        title={t('settings.asrConfig')}
        aside={
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-4" />
            {t('settings.descAsr')}
          </span>
        }
        className="overflow-hidden p-0 min-[820px]:px-0"
      >
        {models[activeModelKey].status && !asrHealthReady ? (
          <p className="border-b bg-accent/50 px-5 py-3 text-[13px] text-accent-foreground">
            {t(
              ASR_MODEL_ORDER.some((mode) => models[mode].status?.ready)
                ? 'settings.modelStorage.noModel'
                : 'settings.modelStorage.downloadFirst',
            )}
          </p>
        ) : null}
        <div className="divide-y">
          {ASR_MODEL_ORDER.map((mode) => (
            <ModelCard
              key={mode}
              mode={mode}
              state={models[mode]}
              anyBusy={anyBusy}
              selected={activeModelKey === mode && Boolean(models[mode].status?.ready)}
              qwen3Ready={qwen3Ready}
              onDownload={() => void handleDownload(mode)}
              onDelete={() => void handleDelete(mode)}
              onCancel={() => void handleCancel(mode)}
              onOpenDirectory={() => void handleOpenDirectory(mode)}
              onSelect={() => handleSelectMode(mode)}
              onSwitchToQwen3={() => handleSelectMode('qwen3-asr')}
              onDownloadQwen3={() => void handleDownload('qwen3-asr')}
            />
          ))}
        </div>

        <InlineFeedback
          className="rounded-none border-x-0 border-b-0"
          status={asrTestStatus}
          testId="asr-test-status"
        />
      </SectionCard>
    </>
  )
}

function ModelCard({
  mode,
  state,
  anyBusy,
  selected,
  qwen3Ready,
  onDownload,
  onDelete,
  onCancel,
  onOpenDirectory,
  onSelect,
  onSwitchToQwen3,
  onDownloadQwen3,
}: {
  mode: ASRModelKey
  state: AsrModeState
  anyBusy: boolean
  selected: boolean
  qwen3Ready: boolean
  onDownload: () => void
  onDelete: () => void
  onCancel: () => void
  onOpenDirectory: () => void
  onSelect: () => void
  onSwitchToQwen3: () => void
  onDownloadQwen3: () => void
}) {
  const { t } = useTranslation()
  const { keyPrefix, modelTag, icon } = ASR_MODE_META[mode]
  const title = t(`settings.${keyPrefix}.title`)
  const ready = Boolean(state.status?.ready)
  const supported = state.status?.supported ?? true
  const hasFiles = Boolean(state.status?.hasFiles || ready)
  const phase = state.progress?.phase ?? state.status?.progress?.phase
  const percent = state.progress?.percent ?? state.status?.progress?.percent ?? 0
  const progressLabel = phase
    ? t(`settings.${keyPrefix}.phase.${phase}`)
    : t(`settings.${keyPrefix}.downloading`)
  const deleteLabel = t(
    state.deleting ? 'settings.modelStorage.deleting' : 'settings.modelStorage.delete',
  )
  const openLabel = t('settings.modelStorage.open')
  const enableLabel = t('settings.modelStorage.enable')
  const helpText =
    mode === 'streaming' && qwen3Ready
      ? t('settings.streamingAsr.helpTwoPass')
      : t(`settings.${keyPrefix}.help`)
  const showLegacyNotice = mode === 'classic' && (hasFiles || selected)

  return (
    <div className={cn('px-4 py-4 min-[820px]:px-5', selected && 'bg-accent/50')}>
      <div className="flex flex-col gap-3 min-[880px]:flex-row min-[880px]:items-center">
        <div className="flex min-w-0 flex-1 gap-3">
          <span
            className={cn(
              'grid size-9 shrink-0 place-items-center rounded-[10px]',
              selected
                ? 'bg-primary/15 text-accent-foreground'
                : 'bg-secondary text-secondary-foreground',
            )}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">{title}</h3>
              {mode === 'qwen3-asr' && (
                <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground">
                  {t('settings.qwen3Asr.badge')}
                </span>
              )}
              {mode === 'classic' && (
                <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {t('settings.localAsr.legacyBadge')}
                </span>
              )}
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-secondary-foreground dark:text-foreground/80">
              {helpText}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{modelTag}</span>
              {ready && (
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      state.status?.runtimeState === 'ready'
                        ? 'bg-emerald-500'
                        : 'bg-muted-foreground/50',
                    )}
                  />
                  {t(`settings.modelStorage.runtime.${state.status?.runtimeState ?? 'unloaded'}`)}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onOpenDirectory}
            disabled={state.deleting}
            aria-label={`${title}: ${openLabel}`}
            title={openLabel}
            className="no-drag cursor-pointer text-muted-foreground"
          >
            <FolderOpen className="h-4 w-4" />
          </Button>
          {hasFiles ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onDelete}
              disabled={state.deleting || state.downloading}
              aria-label={`${title}: ${deleteLabel}`}
              title={deleteLabel}
              className="no-drag cursor-pointer text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              {state.deleting ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </Button>
          ) : null}
          {ready ? (
            <label
              className={cn(
                'relative ml-2 flex h-8 min-w-24 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:opacity-50',
                selected ? 'text-accent-foreground' : 'border hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name="asr-model"
                checked={selected}
                onChange={onSelect}
                disabled={!supported || state.downloading || state.deleting}
                aria-label={title}
                className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              />
              {selected && <Check className="size-4" />}
              {selected ? t('settings.modelStorage.selected') : enableLabel}
            </label>
          ) : (
            <Button
              variant={mode === 'qwen3-asr' ? 'default' : 'outline'}
              size="sm"
              onClick={onDownload}
              disabled={!supported || anyBusy}
              className="ml-2 min-w-24"
              aria-label={`${title} ${t(`settings.${keyPrefix}.download`)}`}
            >
              {state.downloading ? (
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <Download className="size-3.5" />
              )}
              {t(`settings.${keyPrefix}.${state.downloading ? 'downloading' : 'download'}`)}
            </Button>
          )}
        </div>
      </div>
      {showLegacyNotice ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg bg-secondary/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          <div className="flex min-w-0 flex-[1_1_220px] items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-yellow-600 dark:text-yellow-500" />
            <span>{t('settings.localAsr.deprecationNotice')}</span>
          </div>
          {qwen3Ready ? (
            selected ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onSwitchToQwen3}
                disabled={anyBusy}
                className="no-drag h-7 shrink-0 cursor-pointer text-xs"
              >
                {t('settings.localAsr.switchToQwen3')}
              </Button>
            ) : null
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onDownloadQwen3}
              disabled={anyBusy}
              className="no-drag h-7 shrink-0 cursor-pointer text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              {t('settings.localAsr.downloadQwen3')}
            </Button>
          )}
        </div>
      ) : null}
      {state.downloading ? (
        <div className="mt-3 min-[820px]:pl-12">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground">
            <span>{progressLabel}</span>
            <span>{percent}%</span>
            <Button variant="ghost" size="sm" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      ) : null}
      {!supported ? (
        <Alert variant="destructive" className="mt-3">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{t(`settings.${keyPrefix}.unsupported`)}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}
