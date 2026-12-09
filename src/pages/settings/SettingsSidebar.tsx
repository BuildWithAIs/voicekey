import { useEffect, useRef, useState } from 'react'
import { Activity, CheckCircle2, Info, RefreshCw, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { TARGET_LANGUAGES } from '@electron/shared/constants'
import type { AppConfig, UpdateInfo } from '@electron/shared/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { HealthItem, type SaveStatus } from './primitives'

interface SettingsSidebarProps {
  saveStatus: SaveStatus
  config: AppConfig
  asrHealthReady: boolean
  streamingTwoPassReady: boolean
  canTestRefine: boolean
  translateOutput: boolean
}

export function SettingsSidebar({
  saveStatus,
  config,
  asrHealthReady,
  streamingTwoPassReady,
  canTestRefine,
  translateOutput,
}: SettingsSidebarProps) {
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
    <aside className="hidden xl:block">
      <div className="sticky top-0 flex flex-col gap-4">
        <div
          className={cn(
            'flex items-center gap-2.5 rounded-xl border px-4 py-3 text-[13px] font-semibold shadow-sm',
            saveStatus?.state === 'error' || saveStatus?.state === 'invalid'
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : saveStatus?.state === 'saving'
                ? 'bg-secondary text-muted-foreground'
                : 'border-green-500/30 bg-green-500/10 text-green-600 dark:text-green-500',
          )}
          data-testid="save-status-card"
        >
          {saveStatus?.state === 'saving' ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              {t('settings.autoSave.saving')}
            </>
          ) : saveStatus?.state === 'error' || saveStatus?.state === 'invalid' ? (
            <>
              <XCircle className="h-[17px] w-[17px]" />
              {saveStatus.message}
            </>
          ) : (
            <>
              <CheckCircle2 className="h-[17px] w-[17px]" />
              {t('settings.autoSave.saved')}
            </>
          )}
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            <Activity className="h-3.5 w-3.5" />
            {t('settings.connectionTitle')}
          </p>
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

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            <Info className="h-3.5 w-3.5" />
            {t('settings.about')}
          </p>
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
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">{t('settings.aboutHint')}</p>
          )}
          {updateInfo?.hasUpdate ? (
            <Button
              size="sm"
              onClick={() =>
                updateInfo.releaseUrl && window.electronAPI.openExternal(updateInfo.releaseUrl)
              }
              className="no-drag mt-3 w-full cursor-pointer"
            >
              {t('settings.downloadUpdate')}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleCheckUpdate()}
              disabled={checkingUpdate}
              className="no-drag mt-3 w-full cursor-pointer"
            >
              <RefreshCw className={cn('h-4 w-4', checkingUpdate && 'animate-spin')} />
              {checkingUpdate ? t('settings.checkingUpdate') : t('settings.checkUpdate')}
            </Button>
          )}
        </div>
      </div>
    </aside>
  )
}
