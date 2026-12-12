import { useEffect, useRef, useState } from 'react'
import { Activity, Info, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { TARGET_LANGUAGES } from '@electron/shared/constants'
import type { AppConfig, UpdateInfo } from '@electron/shared/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SectionCard } from './primitives'

interface SystemStatusProps {
  config: AppConfig
  asrHealthReady: boolean
  streamingTwoPassReady: boolean
  canTestRefine: boolean
  translateOutput: boolean
}

export function SystemStatus({
  config,
  asrHealthReady,
  streamingTwoPassReady,
  canTestRefine,
  translateOutput,
}: SystemStatusProps) {
  const { t } = useTranslation()
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const loadedRef = useRef(false)

  useEffect(() => {
    if (loadedRef.current) return
    loadedRef.current = true
    void window.electronAPI
      .getUpdateStatus()
      .then((info) => {
        if (info) setUpdateInfo(info)
      })
      .catch((error) => console.error('Failed to load update status:', error))
  }, [])

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true)
    setUpdateInfo(null)
    try {
      setUpdateInfo(await window.electronAPI.checkForUpdates())
    } catch (error) {
      console.error('Update check failed:', error)
      setUpdateInfo({
        hasUpdate: false,
        latestVersion: '',
        releaseUrl: '',
        releaseNotes: '',
        error: 'failed',
      })
    } finally {
      setCheckingUpdate(false)
    }
  }

  const streamingEnabled = config.asr.streamingEnabled ?? false
  const qwen3Selected = !streamingEnabled && config.asr.classicModel === 'qwen3-asr'
  const asrHealthStatus = t(
    asrHealthReady
      ? streamingEnabled
        ? streamingTwoPassReady
          ? 'settings.health.asrStreamingTwoPassReady'
          : 'settings.health.asrStreamingReady'
        : qwen3Selected
          ? 'settings.health.asrQwen3Ready'
          : 'settings.health.asrLocalReady'
      : streamingEnabled
        ? 'settings.health.asrStreamingMissing'
        : qwen3Selected
          ? 'settings.health.asrQwen3Missing'
          : 'settings.health.asrLocalMissing',
  )

  const translationActive = config.translation.enabled || translateOutput
  const activeTargetLanguage = TARGET_LANGUAGES.find(
    (lang) => lang.value === config.translation.targetLanguage,
  )
  const translationModes = [
    translateOutput ? t('settings.health.dictationTranslation') : null,
    config.translation.enabled ? t('settings.health.selectedTextTranslation') : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const targetLanguageLabel = activeTargetLanguage
    ? t(`settings.translation.languages.${activeTargetLanguage.value}`)
    : config.translation.targetLanguage

  return (
    <>
      <SectionCard
        icon={<Activity className="size-[18px]" />}
        title={t('settings.connectionTitle')}
      >
        <div className="grid gap-4 min-[980px]:grid-cols-3 min-[980px]:divide-x">
          <HealthItem
            on={asrHealthReady}
            title={t('settings.health.asr')}
            status={asrHealthStatus}
          />
          <HealthItem
            on={canTestRefine}
            title={t('settings.health.refine')}
            status={canTestRefine ? t('settings.health.refineOn') : t('settings.health.refineOff')}
          />
          <HealthItem
            on={translationActive}
            title={t('settings.health.translation')}
            status={
              translationActive
                ? `${translationModes} → ${targetLanguageLabel}`
                : t('settings.health.translationOff')
            }
          />
        </div>
      </SectionCard>
      <SectionCard icon={<Info className="size-[18px]" />} title={t('settings.about')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[13px] font-semibold text-foreground">
              {t('settings.version', { version: __APP_VERSION__ })}
            </div>
            {updateInfo?.hasUpdate ? (
              <p className="mt-1 text-xs font-medium text-green-600 dark:text-green-500">
                {t('settings.hasUpdate', { version: updateInfo.latestVersion })}
              </p>
            ) : updateInfo?.hasUpdate === false && !updateInfo.error ? (
              <p className="mt-1 text-xs text-muted-foreground">{t('settings.noUpdate')}</p>
            ) : updateInfo?.error ? (
              <p className="mt-1 text-xs text-destructive">{t('settings.updateError')}</p>
            ) : null}
          </div>
          {updateInfo?.hasUpdate ? (
            <Button
              size="sm"
              onClick={() =>
                updateInfo.releaseUrl && window.electronAPI.openExternal(updateInfo.releaseUrl)
              }
              className="no-drag cursor-pointer"
            >
              {t('settings.downloadUpdate')}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleCheckUpdate()}
              disabled={checkingUpdate}
              className="no-drag cursor-pointer"
            >
              <RefreshCw className={cn('h-4 w-4', checkingUpdate && 'animate-spin')} />
              {checkingUpdate ? t('settings.checkingUpdate') : t('settings.checkUpdate')}
            </Button>
          )}
        </div>
      </SectionCard>
    </>
  )
}

function HealthItem({ on, title, status }: { on: boolean; title: string; status: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span
        className={cn(
          'size-2 shrink-0 rounded-full',
          on ? 'bg-emerald-500' : 'bg-muted-foreground/40',
        )}
      />
      <div>
        <div className="text-sm font-medium">{title}</div>
        <div className="mt-1 text-xs text-muted-foreground">{status}</div>
      </div>
    </div>
  )
}
