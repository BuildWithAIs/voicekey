import { useEffect, useRef, useState } from 'react'
import { Info, RefreshCw, ScrollText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UpdateInfo } from '@electron/shared/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SectionCard } from './primitives'

export function SystemStatus({ onViewLogs }: { onViewLogs: () => void }) {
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
        if (info?.hasUpdate) setUpdateInfo(info)
      })
      .catch((error) => console.error('Failed to load update status:', error))
  }, [])

  useEffect(() => {
    if (!updateInfo || updateInfo.hasUpdate || updateInfo.error) return
    const timer = window.setTimeout(() => setUpdateInfo(null), 3000)
    return () => window.clearTimeout(timer)
  }, [updateInfo])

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

  return (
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
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onViewLogs}>
            <ScrollText className="size-4" />
            {t('settings.viewLogs')}
          </Button>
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
      </div>
    </SectionCard>
  )
}
