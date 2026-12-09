import { useRef, useState } from 'react'
import { AlertTriangle, ScrollText, SlidersHorizontal } from 'lucide-react'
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
import { isRefineConfigComplete } from './settings-config'
import { AsrSection, useAsrModels } from './settings/AsrSection'
import { LinuxIntegrationSection } from './settings/LinuxIntegrationSection'
import { LlmRefineSection, type LlmRefineSectionHandle } from './settings/LlmRefineSection'
import { SectionCard, ToggleRow } from './settings/primitives'
import { SettingsSidebar } from './settings/SettingsSidebar'
import {
  isHotkeyDirty,
  isLlmRefineDirty,
  useSettingsAutoSave,
} from './settings/useSettingsAutoSave'

export default function SettingsPage() {
  const { t } = useTranslation()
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

  return (
    <div className="mx-auto max-w-[1040px] px-8 py-7">
      <div className="mb-6">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
          <SlidersHorizontal className="h-3 w-3" />
          {t('settings.eyebrow')}
        </span>
        <h1 className="mt-2 font-display text-[27px] font-bold tracking-tight text-foreground">
          {t('settings.title')}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('settings.subtitle')}</p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_256px]">
        <div className="flex min-w-0 flex-col gap-4">
          <SectionCard
            icon={<SlidersHorizontal className="h-[18px] w-[18px]" />}
            title={t('settings.appPreferences')}
            desc={t('settings.descGeneral')}
          >
            <div className="space-y-2">
              <Label htmlFor="appLanguage">{t('settings.appLanguage')}</Label>
              <Select value={config.app.language} onValueChange={handleAppLanguageChange}>
                <SelectTrigger id="appLanguage" className="no-drag w-full cursor-pointer">
                  <SelectValue placeholder={t('settings.languagePlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="system">{t('settings.systemLanguage')}</SelectItem>
                  <SelectItem value="zh">{t('settings.languageChinese')}</SelectItem>
                  <SelectItem value="en">{t('settings.languageEnglish')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="mt-4">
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

          <AsrSection
            asr={config.asr}
            isConfigLoading={isConfigLoading}
            models={models}
            patchMode={patchMode}
            hostCapabilities={hostCapabilities}
            setConfig={setConfig}
            commitOriginalConfig={commitOriginalConfig}
          />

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

          <SectionCard
            icon={<ScrollText className="h-[18px] w-[18px]" />}
            title={t('settings.troubleshooting')}
            desc={t('settings.descLogs')}
          >
            <div className="flex items-center justify-between gap-4">
              <p className="max-w-[420px] text-xs leading-relaxed text-muted-foreground">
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

          <LogViewerDialog open={logDialogOpen} onOpenChange={setLogDialogOpen} />
        </div>

        <SettingsSidebar
          saveStatus={saveStatus}
          config={config}
          asrHealthReady={asrHealthReady}
          streamingTwoPassReady={streamingTwoPassReady}
          canTestRefine={canTestRefine}
          translateOutput={normalizedRefine.translateOutput}
        />
      </div>
    </div>
  )
}
