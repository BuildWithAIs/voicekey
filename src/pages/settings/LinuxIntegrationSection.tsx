import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Info, Monitor } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AppConfig, LinuxIntegrationStatus } from '@electron/shared/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { SectionCard, type SaveStatus } from './primitives'
import { AUTO_SAVE_DELAY_MS } from './useSettingsAutoSave'

interface LinuxIntegrationSectionProps {
  config: AppConfig
  isConfigLoading: boolean
  saveStatus: SaveStatus
  setSaveStatus: (status: SaveStatus) => void
  clearAutoSaveTimer: () => void
  commitOriginalConfig: (updater: (prev: AppConfig | null) => AppConfig | null) => void
  getHotkeyErrorMessage: (hotkey: AppConfig['hotkey']) => string | null
}

export function LinuxIntegrationSection({
  config,
  isConfigLoading,
  saveStatus,
  setSaveStatus,
  clearAutoSaveTimer,
  commitOriginalConfig,
  getHotkeyErrorMessage,
}: LinuxIntegrationSectionProps) {
  const { t } = useTranslation()
  const [status, setStatus] = useState<LinuxIntegrationStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshStatus = useCallback(() => {
    void window.electronAPI.getLinuxIntegrationStatus().then(
      (next) => {
        setStatus(next)
        setError(next.error ?? null)
      },
      (err: unknown) => setError(err instanceof Error ? err.message : String(err)),
    )
  }, [])

  useEffect(() => {
    refreshStatus()
  }, [refreshStatus])

  useEffect(() => {
    if (isConfigLoading) return
    const timer = setTimeout(() => refreshStatus(), AUTO_SAVE_DELAY_MS + 500)
    return () => clearTimeout(timer)
  }, [
    config.hotkey.pttKey,
    config.hotkey.pasteLastKey,
    config.hotkey.toggleSettings,
    config.hotkey.translateKey,
    config.translation.enabled,
    isConfigLoading,
    refreshStatus,
  ])

  const handleInstall = async () => {
    const hotkeyError = getHotkeyErrorMessage(config.hotkey)
    if (hotkeyError) {
      setError(hotkeyError)
      return
    }
    setBusy(true)
    setError(null)
    try {
      clearAutoSaveTimer()
      await window.electronAPI.setConfig({
        hotkey: config.hotkey,
        translation: config.translation,
      })
      commitOriginalConfig((prev) =>
        prev ? { ...prev, hotkey: config.hotkey, translation: config.translation } : prev,
      )
      setStatus(await window.electronAPI.installLinuxIntegration())
      setSaveStatus(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async () => {
    setBusy(true)
    setError(null)
    try {
      setStatus(await window.electronAPI.removeLinuxIntegration())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const ready = Boolean(
    status?.available && status.installed && status.connected && !status.needsRepair,
  )
  if (!error && (!status || (status.session === 'x11' && !status.installed))) return null

  return (
    <SectionCard
      icon={<Monitor className="h-[18px] w-[18px]" />}
      title={t('settings.linuxIntegration.title')}
    >
      <div className="space-y-4">
        {status?.available ? (
          <p className="text-sm font-medium">
            {t(
              ready
                ? 'settings.linuxIntegration.ready'
                : status.installed
                  ? 'settings.linuxIntegration.installedNeedsRepair'
                  : 'settings.linuxIntegration.notInstalled',
            )}
          </p>
        ) : status && !error ? (
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              {t(
                status.session === 'x11'
                  ? 'settings.linuxIntegration.x11Fallback'
                  : 'settings.linuxIntegration.waylandUnsupported',
              )}
            </AlertDescription>
          </Alert>
        ) : null}

        {status?.conflicts.length ? (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {t('settings.linuxIntegration.conflicts', { conflicts: status.conflicts.join(', ') })}
            </AlertDescription>
          </Alert>
        ) : null}

        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {status?.available && status.configPath && (
          <div className="rounded-lg border bg-secondary/50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('settings.linuxIntegration.configPath')}
            </p>
            <p className="mt-1 break-all font-mono text-xs text-foreground">{status.configPath}</p>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {t('settings.linuxIntegration.backupHelp')}
            </p>
          </div>
        )}

        {status?.available && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleInstall()}
              disabled={
                busy ||
                saveStatus?.state === 'saving' ||
                !status?.available ||
                Boolean(status?.error) ||
                Boolean(status?.conflicts.length)
              }
              className="no-drag cursor-pointer"
            >
              {busy
                ? t('settings.linuxIntegration.working')
                : status?.installed
                  ? t('settings.linuxIntegration.repair')
                  : t('settings.linuxIntegration.install')}
            </Button>
            {status?.installed && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleRemove()}
                disabled={busy || !status.available}
                className="no-drag cursor-pointer text-muted-foreground"
              >
                {t('settings.linuxIntegration.remove')}
              </Button>
            )}
          </div>
        )}
      </div>
    </SectionCard>
  )
}
