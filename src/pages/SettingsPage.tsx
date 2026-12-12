import { useRef, useState } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import {
  AlertTriangle,
  CheckCircle2,
  Keyboard,
  Loader2,
  Mic,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { LOG_FILE_MAX_SIZE_MB, LOG_RETENTION_DAYS } from '@electron/shared/constants'
import { normalizeLLMRefineConfig } from '@electron/shared/llm-config'
import { HotkeySettings } from '@/components/HotkeySettings'
import { LogViewerDialog } from '@/components/LogViewerDialog'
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
import { isRefineConfigComplete } from './settings-config'
import { AsrSection, useAsrModels } from './settings/AsrSection'
import { LinuxIntegrationSection } from './settings/LinuxIntegrationSection'
import { LlmRefineSection, type LlmRefineSectionHandle } from './settings/LlmRefineSection'
import { SectionCard, ToggleRow } from './settings/primitives'
import { SystemStatus } from './settings/SystemStatus'
import {
  isHotkeyDirty,
  isLlmRefineDirty,
  useSettingsAutoSave,
} from './settings/useSettingsAutoSave'

const tabs = [
  { id: 'voice', icon: Mic },
  { id: 'text', icon: Sparkles },
  { id: 'shortcuts', icon: Keyboard },
  { id: 'general', icon: SlidersHorizontal },
] as const

export default function SettingsPage({ initialTab = 'voice' }: { initialTab?: 'voice' | 'text' }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<string>(initialTab)
  const [logDialogOpen, setLogDialogOpen] = useState(false)
  const llmSectionRef = useRef<LlmRefineSectionHandle>(null)

  const {
    config,
    setConfig,
    originalConfig,
    commitOriginalConfig,
    latestConfigRef,
    isConfigLoading,
    saveStatus,
    hasPendingChanges,
    setSaveStatus,
    clearAutoSaveTimer,
    flushAutoSave,
    handleAppLanguageChange,
    getHotkeyErrorMessage,
    getRefineErrorMessage,
  } = useSettingsAutoSave({
    onConfigLoaded: () => llmSectionRef.current?.resetOnLoad(),
    onConfigPersisted: () => llmSectionRef.current?.clearRevealedSecret(),
  })

  const { models, patchMode, hostCapabilities } = useAsrModels()

  const normalizedRefine = normalizeLLMRefineConfig(config.llmRefine)
  const canTestRefine = isRefineConfigComplete(normalizedRefine)
  const hotkeyValidationMessage =
    originalConfig && isHotkeyDirty(config.hotkey, originalConfig.hotkey)
      ? getHotkeyErrorMessage(config.hotkey)
      : null
  const refineValidationMessage =
    originalConfig && isLlmRefineDirty(normalizedRefine, originalConfig.llmRefine)
      ? getRefineErrorMessage(normalizedRefine)
      : null
  const asrHealthReady =
    (config.asr.streamingEnabled ?? false)
      ? Boolean(models.streaming.status?.ready)
      : config.asr.classicModel === 'qwen3-asr'
        ? Boolean(models['qwen3-asr'].status?.ready)
        : Boolean(models.classic.status?.ready)
  const streamingTwoPassReady = Boolean(models['qwen3-asr'].status?.ready)

  if (!isConfigLoading && !originalConfig) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3">
        <p role="alert" className="text-sm text-muted-foreground">
          {t('settings.loadFailed')}
        </p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          {t('common.retry')}
        </Button>
      </div>
    )
  }

  const failed = saveStatus?.state === 'error' || saveStatus?.state === 'invalid'
  const saving = saveStatus?.state === 'saving' || (!failed && hasPendingChanges)
  const StatusIcon = failed ? AlertTriangle : saving || isConfigLoading ? Loader2 : CheckCircle2

  return (
    <Tabs.Root
      value={tab}
      onValueChange={(next) => {
        llmSectionRef.current?.clearRevealedSecret()
        setTab(next)
      }}
      className="vk-settings mx-auto flex h-full max-w-[980px] flex-col"
    >
      <header className="shrink-0 px-4 pt-5 min-[820px]:px-9 min-[820px]:pt-7">
        <div className="flex items-center justify-between gap-4">
          <h1 className="shrink-0 font-display text-[26px] font-bold tracking-tight">
            {t('settings.title')}
          </h1>
          <span
            role="status"
            data-testid="save-status-card"
            className={cn(
              'flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground',
              failed && 'text-destructive',
            )}
          >
            <StatusIcon
              className={cn(
                'size-4 shrink-0',
                (saving || isConfigLoading) && 'animate-spin',
                saveStatus?.state === 'success' &&
                  !saving &&
                  'text-emerald-600 dark:text-emerald-400',
              )}
            />
            <span className="max-h-16 overflow-auto wrap-anywhere">
              {failed
                ? saveStatus.message
                : t(
                    isConfigLoading
                      ? 'common.loading'
                      : saving
                        ? 'settings.autoSave.saving'
                        : saveStatus
                          ? 'settings.autoSave.saved'
                          : 'settings.autoSave.idle',
                  )}
            </span>
          </span>
        </div>
        <Tabs.List
          aria-label={t('settings.title')}
          className="mt-3 flex justify-between gap-1 border-b min-[820px]:justify-start min-[820px]:gap-3 min-[960px]:gap-7"
        >
          {tabs.map(({ id, icon: Icon }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className="no-drag -mb-px flex cursor-pointer items-center gap-2 border-b-2 border-transparent px-0.5 py-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-ring data-[state=active]:border-primary data-[state=active]:text-accent-foreground min-[820px]:px-1 min-[820px]:text-sm"
            >
              <Icon className="hidden size-4 min-[910px]:block" />
              {t(`settings.tabs.${id}`)}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </header>
      <Tabs.Content value="voice" forceMount>
        <AsrSection
          active={tab === 'voice'}
          asr={config.asr}
          isConfigLoading={isConfigLoading}
          models={models}
          patchMode={patchMode}
          hostCapabilities={hostCapabilities}
          setConfig={setConfig}
          commitOriginalConfig={commitOriginalConfig}
        />
      </Tabs.Content>
      <Tabs.Content value="text" forceMount>
        <LlmRefineSection
          ref={llmSectionRef}
          config={config}
          isConfigLoading={isConfigLoading}
          latestConfigRef={latestConfigRef}
          refineValidationMessage={refineValidationMessage}
          setConfig={setConfig}
          commitOriginalConfig={commitOriginalConfig}
          flushAutoSave={flushAutoSave}
        />
      </Tabs.Content>
      <Tabs.Content value="shortcuts">
        <div className="space-y-3">
          <HotkeySettings
            value={config.hotkey}
            originalValue={originalConfig?.hotkey ?? null}
            isLoading={isConfigLoading}
            onChange={(hotkey) => setConfig((prev) => ({ ...prev, hotkey }))}
          />
          {hotkeyValidationMessage && (
            <Alert variant="destructive" data-testid="hotkey-validation-status">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{hotkeyValidationMessage}</AlertDescription>
            </Alert>
          )}
        </div>

        {window.electronAPI.platform === 'linux' && (
          <LinuxIntegrationSection
            config={config}
            isConfigLoading={isConfigLoading}
            saveStatus={saveStatus}
            setSaveStatus={setSaveStatus}
            clearAutoSaveTimer={clearAutoSaveTimer}
            commitOriginalConfig={commitOriginalConfig}
            getHotkeyErrorMessage={getHotkeyErrorMessage}
          />
        )}
      </Tabs.Content>
      <Tabs.Content value="general" forceMount>
        <SectionCard
          icon={<SlidersHorizontal className="h-[18px] w-[18px]" />}
          title={t('settings.appPreferences')}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Label htmlFor="appLanguage">{t('settings.appLanguage')}</Label>
            <Select value={config.app.language} onValueChange={handleAppLanguageChange}>
              <SelectTrigger id="appLanguage" className="no-drag w-44 max-w-full cursor-pointer">
                <SelectValue placeholder={t('settings.languagePlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="system">{t('settings.systemLanguage')}</SelectItem>
                <SelectItem value="zh">{t('settings.languageChinese')}</SelectItem>
                <SelectItem value="en">{t('settings.languageEnglish')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="mt-4 border-t pt-4">
            <ToggleRow
              title={t('settings.autoLaunch')}
              desc={t('settings.autoLaunchHelp')}
              checked={config.app.autoLaunch ?? false}
              onChange={(checked) =>
                setConfig((prev) => ({ ...prev, app: { ...prev.app, autoLaunch: checked } }))
              }
            />
          </div>
        </SectionCard>

        <SystemStatus
          config={config}
          asrHealthReady={asrHealthReady}
          streamingTwoPassReady={streamingTwoPassReady}
          canTestRefine={canTestRefine}
          translateOutput={normalizedRefine.translateOutput}
        />
        <SectionCard
          icon={<ScrollText className="h-[18px] w-[18px]" />}
          title={t('settings.troubleshooting')}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-[1_1_240px] text-xs leading-relaxed text-muted-foreground">
              {t('settings.logsDescription', {
                days: LOG_RETENTION_DAYS,
                size: LOG_FILE_MAX_SIZE_MB,
              })}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLogDialogOpen(true)}
              className="no-drag shrink-0 cursor-pointer"
            >
              <ScrollText className="h-4 w-4" />
              {t('settings.viewLogs')}
            </Button>
          </div>
        </SectionCard>
      </Tabs.Content>
      <LogViewerDialog open={logDialogOpen} onOpenChange={setLogDialogOpen} />
    </Tabs.Root>
  )
}
