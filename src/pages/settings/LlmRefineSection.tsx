import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { AlertTriangle, Eye, EyeOff, KeyRound, Languages, Plug, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  LLM_PROVIDERS,
  STORED_SECRET_PLACEHOLDER,
  TARGET_LANGUAGES,
} from '@electron/shared/constants'
import {
  getLLMProviderConfigKey,
  normalizeLLMRefineConfig,
  resolveLLMConnection,
} from '@electron/shared/llm-config'
import { normalizeRefineBaseUrl } from '@electron/shared/refine-url'
import type { AppConfig, LLMProvider } from '@electron/shared/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { formatHotkey } from '@/lib/hotkey-utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  getRefineConnectionFingerprint,
  invalidateRefineConnection,
  isRefineConfigComplete,
  isRefineConnectionCacheFresh,
  markRefineConnectionValidated,
  normalizeRendererConfig,
  reconcileRefineFeaturesAfterConnectionChange,
  type RefineConnectionValidationCache,
  type RefineFeatureFlags,
} from '../settings-config'
import { InlineFeedback, SectionCard, ToggleRow, type TestStatus } from './primitives'

type BuiltInProviderSpec = {
  selectId: string
  placeholderKey: string
  models: ReadonlyArray<{ id: string; label: string }>
  defaultModel: string
  hasOAuthConnect?: boolean
}

const BUILT_IN_PROVIDER_SPECS: Record<
  Exclude<LLMProvider, 'custom-compatible'>,
  BuiltInProviderSpec
> = {
  openai: {
    selectId: 'openAIModel',
    placeholderKey: 'settings.openAIApiKeyPlaceholder',
    defaultModel: LLM_PROVIDERS.DEFAULT_OPENAI_MODEL,
    models: [{ id: LLM_PROVIDERS.DEFAULT_OPENAI_MODEL, label: LLM_PROVIDERS.DEFAULT_OPENAI_MODEL }],
  },
  anthropic: {
    selectId: 'anthropicModel',
    placeholderKey: 'settings.anthropicApiKeyPlaceholder',
    defaultModel: LLM_PROVIDERS.DEFAULT_ANTHROPIC_MODEL,
    models: [{ id: LLM_PROVIDERS.DEFAULT_ANTHROPIC_MODEL, label: 'Claude Haiku 5.5' }],
  },
  deepseek: {
    selectId: 'deepSeekModel',
    placeholderKey: 'settings.deepSeekApiKeyPlaceholder',
    defaultModel: LLM_PROVIDERS.DEFAULT_DEEPSEEK_MODEL,
    models: LLM_PROVIDERS.DEEPSEEK_MODELS.map((id) => ({ id, label: 'DeepSeek · V4.1 Flash' })),
  },
  openrouter: {
    selectId: 'openRouterModel',
    placeholderKey: 'settings.openRouterApiKeyPlaceholder',
    defaultModel: LLM_PROVIDERS.DEFAULT_OPENROUTER_MODEL,
    models: LLM_PROVIDERS.OPENROUTER_MODELS,
  },
  tokendance: {
    selectId: 'tokenDanceModel',
    placeholderKey: 'settings.tokenDanceApiKeyPlaceholder',
    defaultModel: LLM_PROVIDERS.DEFAULT_TOKENDANCE_MODEL,
    models: LLM_PROVIDERS.TOKENDANCE_MODELS,
    hasOAuthConnect: true,
  },
}

const BASE_PROVIDER_OPTIONS = [
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'tokendance', label: 'TokenDance' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'openrouter', label: 'OpenRouter' },
]

export interface LlmRefineSectionHandle {
  resetOnLoad: () => void
  clearRevealedSecret: () => void
}

interface LlmRefineSectionProps {
  config: AppConfig
  isConfigLoading: boolean
  latestConfigRef: React.MutableRefObject<AppConfig>
  refineValidationMessage: string | null
  setConfig: (updater: AppConfig | ((prev: AppConfig) => AppConfig)) => void
  commitOriginalConfig: (
    updater: AppConfig | ((prev: AppConfig | null) => AppConfig | null),
  ) => void
  flushAutoSave: () => Promise<void>
}

export const LlmRefineSection = forwardRef<LlmRefineSectionHandle, LlmRefineSectionProps>(
  (
    {
      config,
      isConfigLoading,
      latestConfigRef,
      refineValidationMessage,
      setConfig,
      commitOriginalConfig,
      flushAutoSave,
    },
    ref,
  ) => {
    const { t } = useTranslation()
    const [visibleSecret, setVisibleSecret] = useState<{ id: string; value?: string } | null>(null)
    const [revealingSecretId, setRevealingSecretId] = useState<string | null>(null)
    const [testingRefine, setTestingRefine] = useState(false)
    const [refineTestStatus, setRefineTestStatus] = useState<TestStatus>(null)
    const [connectingTokenDance, setConnectingTokenDance] = useState(false)

    const revealRequestIdRef = useRef(0)
    const validationCacheRef = useRef<RefineConnectionValidationCache>(new Map())
    const testInFlightRef = useRef(false)
    const featureFlagsSnapshotRef = useRef<RefineFeatureFlags | null>(null)

    const clearRevealedSecret = () => {
      setVisibleSecret(null)
      setRevealingSecretId(null)
      revealRequestIdRef.current += 1
    }

    useImperativeHandle(ref, () => ({
      resetOnLoad: () => {
        featureFlagsSnapshotRef.current = null
        validationCacheRef.current.clear()
      },
      clearRevealedSecret,
    }))

    const normalizedRefine = normalizeLLMRefineConfig(config.llmRefine)
    const activeConnection = resolveLLMConnection(normalizedRefine)
    const provider = normalizedRefine.provider
    const canTestRefine = isRefineConfigComplete(normalizedRefine)

    useEffect(() => {
      if (
        isConfigLoading ||
        canTestRefine ||
        (!normalizedRefine.enabled &&
          !normalizedRefine.translateOutput &&
          !config.translation.enabled)
      ) {
        return
      }
      setConfig((prev) => {
        const result = reconcileRefineFeaturesAfterConnectionChange(
          prev,
          prev.llmRefine,
          featureFlagsSnapshotRef.current,
        )
        featureFlagsSnapshotRef.current = result.snapshot
        return result.config
      })
    }, [
      canTestRefine,
      config.translation.enabled,
      isConfigLoading,
      normalizedRefine.enabled,
      normalizedRefine.translateOutput,
      setConfig,
    ])

    const disableRefineDependentFeatures = () => {
      setConfig((prev) => {
        const current = normalizeLLMRefineConfig(prev.llmRefine)
        if (!current.enabled && !current.translateOutput && !prev.translation.enabled) return prev
        return {
          ...prev,
          llmRefine: { ...prev.llmRefine, enabled: false, translateOutput: false },
          translation: { ...prev.translation, enabled: false },
        }
      })
    }

    const verifyRefineConnection = async (forFeatureEnable: boolean): Promise<boolean> => {
      if (testInFlightRef.current) return false
      const currentRefine = normalizeLLMRefineConfig(latestConfigRef.current.llmRefine)
      const fingerprint = getRefineConnectionFingerprint(currentRefine)

      if (!isRefineConfigComplete(currentRefine)) {
        invalidateRefineConnection(validationCacheRef.current, fingerprint)
        const message = t(
          forFeatureEnable
            ? 'settings.result.refineConfigBeforeEnable'
            : 'settings.result.refineConfigRequired',
        )
        setRefineTestStatus({ type: 'error', message })
        disableRefineDependentFeatures()
        if (forFeatureEnable) toast.warning(message)
        return false
      }

      if (
        forFeatureEnable &&
        isRefineConnectionCacheFresh(validationCacheRef.current, fingerprint, Date.now())
      ) {
        return true
      }

      testInFlightRef.current = true
      setTestingRefine(true)
      setRefineTestStatus(null)
      try {
        const result = await window.electronAPI.testRefineConnection(currentRefine)
        const tested = resolveLLMConnection(currentRefine)
        const latest = resolveLLMConnection(
          normalizeLLMRefineConfig(latestConfigRef.current.llmRefine),
        )
        const connectionChanged =
          tested.provider !== latest.provider ||
          tested.endpoint !== latest.endpoint ||
          tested.model !== latest.model ||
          (latest.apiKey !== STORED_SECRET_PLACEHOLDER && tested.apiKey !== latest.apiKey)

        if (result.ok)
          markRefineConnectionValidated(validationCacheRef.current, fingerprint, Date.now())
        else invalidateRefineConnection(validationCacheRef.current, fingerprint)

        if (connectionChanged) return false
        if (result.ok) {
          setRefineTestStatus({
            type: 'success',
            message: t('settings.result.refineConnectionSuccess'),
          })
          return true
        }

        setRefineTestStatus({
          type: 'error',
          message: result.message
            ? t('settings.result.refineTestFailed', { message: result.message })
            : t('settings.result.refineConnectionFailed'),
        })
        disableRefineDependentFeatures()
        if (forFeatureEnable) {
          toast.error(t('settings.result.refineConnectionBeforeEnableFailed'), {
            description: result.message,
          })
        }
        return false
      } catch (error) {
        invalidateRefineConnection(validationCacheRef.current, fingerprint)
        const message = error instanceof Error ? error.message : t('common.unknownError')
        setRefineTestStatus({
          type: 'error',
          message: t('settings.result.refineTestFailed', { message }),
        })
        disableRefineDependentFeatures()
        if (forFeatureEnable) {
          toast.error(t('settings.result.refineConnectionBeforeEnableFailed'), {
            description: message,
          })
        }
        return false
      } finally {
        testInFlightRef.current = false
        setTestingRefine(false)
      }
    }

    const handleFeatureToggle = async (
      feature: 'refine' | 'translateOutput' | 'translation',
      checked: boolean,
    ) => {
      if (checked && !(await verifyRefineConnection(true))) return
      featureFlagsSnapshotRef.current = null
      setConfig((prev) =>
        feature === 'translation'
          ? { ...prev, translation: { ...prev.translation, enabled: checked } }
          : {
              ...prev,
              llmRefine: {
                ...prev.llmRefine,
                ...(feature === 'refine' ? { enabled: checked } : { translateOutput: checked }),
              },
            },
      )
    }

    const handleProviderChange = (value: string) => {
      clearRevealedSecret()
      setRefineTestStatus(null)
      const prev = latestConfigRef.current
      const nextRefine = normalizeLLMRefineConfig({
        ...prev.llmRefine,
        provider: value as LLMProvider,
      })
      const result = reconcileRefineFeaturesAfterConnectionChange(
        prev,
        nextRefine,
        featureFlagsSnapshotRef.current,
      )
      featureFlagsSnapshotRef.current = result.snapshot
      setConfig(result.config)

      if (result.shouldReverifyConnection) {
        void verifyRefineConnection(true).then((ok) => {
          if (!ok) featureFlagsSnapshotRef.current = null
        })
      }
    }

    const updateProviderField = (
      targetProvider: LLMProvider,
      patch: Partial<{ apiKey: string; model: string; endpoint: string }>,
    ) => {
      setRefineTestStatus(null)
      disableRefineDependentFeatures()
      if ('apiKey' in patch) {
        const secretId = `llm-refine:${targetProvider}`
        setVisibleSecret((current) => (current?.id === secretId ? { id: current.id } : current))
      }
      const key = getLLMProviderConfigKey(targetProvider)
      setConfig((prev) => ({
        ...prev,
        llmRefine:
          targetProvider === 'custom-compatible'
            ? { ...prev.llmRefine, custom: { ...prev.llmRefine.custom, ...patch } }
            : normalizeLLMRefineConfig({
                ...prev.llmRefine,
                [key]: { ...prev.llmRefine[key], ...patch },
              }),
      }))
    }

    const handleTokenDanceConnect = async () => {
      if (connectingTokenDance) return
      setConnectingTokenDance(true)
      setRefineTestStatus(null)
      try {
        await flushAutoSave()
        const result = await window.electronAPI.connectTokenDance()
        if (!result.ok) {
          setRefineTestStatus({
            type: 'error',
            message: t('settings.tokenDanceConnectFailed', {
              message: result.message ?? t('common.unknownError'),
            }),
          })
          return
        }
        const persisted = normalizeRendererConfig(await window.electronAPI.getConfig())
        commitOriginalConfig(persisted)
        setConfig((current) => ({ ...current, llmRefine: persisted.llmRefine }))
        setVisibleSecret(null)
        invalidateRefineConnection(
          validationCacheRef.current,
          getRefineConnectionFingerprint(normalizeLLMRefineConfig(persisted.llmRefine)),
        )
        setRefineTestStatus({ type: 'success', message: t('settings.tokenDanceConnectSuccess') })
      } catch (error) {
        const message = error instanceof Error ? error.message : t('common.unknownError')
        setRefineTestStatus({
          type: 'error',
          message: t('settings.tokenDanceConnectFailed', { message }),
        })
      } finally {
        setConnectingTokenDance(false)
      }
    }

    const secretId = `llm-refine:${provider}`
    const isApiKeyVisible = visibleSecret?.id === secretId
    const displayedApiKey =
      isApiKeyVisible && activeConnection.apiKey === STORED_SECRET_PLACEHOLDER
        ? (visibleSecret.value ?? activeConnection.apiKey)
        : activeConnection.apiKey

    const handleSecretVisibilityToggle = async () => {
      if (visibleSecret?.id === secretId) {
        revealRequestIdRef.current += 1
        setVisibleSecret(null)
        return
      }
      if (activeConnection.apiKey !== STORED_SECRET_PLACEHOLDER) {
        revealRequestIdRef.current += 1
        setVisibleSecret({ id: secretId })
        return
      }
      const requestId = ++revealRequestIdRef.current
      setVisibleSecret(null)
      setRevealingSecretId(secretId)
      try {
        const secret = await window.electronAPI.getConfigSecret({ scope: 'llm-refine', provider })
        if (revealRequestIdRef.current === requestId)
          setVisibleSecret({ id: secretId, value: secret })
      } catch {
        window.electronAPI.log({
          level: 'error',
          message: 'Failed to reveal saved API key',
          scope: 'settings',
        })
      } finally {
        if (revealRequestIdRef.current === requestId) setRevealingSecretId(null)
      }
    }

    const builtInSpec = provider === 'custom-compatible' ? null : BUILT_IN_PROVIDER_SPECS[provider]
    const providerOptions =
      provider === 'custom-compatible'
        ? [
            ...BASE_PROVIDER_OPTIONS,
            { value: 'custom-compatible', label: t('settings.llmProviderCustom') },
          ]
        : BASE_PROVIDER_OPTIONS

    return (
      <>
        <SectionCard
          icon={<Plug className="size-[18px]" />}
          title={t('settings.connection')}
          desc={t('settings.llmConnectionHelp')}
        >
          <div className="grid gap-4 min-[820px]:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="provider">{t('settings.llmProvider')}</Label>
              <Select value={provider} onValueChange={handleProviderChange}>
                <SelectTrigger id="provider" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {providerOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {builtInSpec ? (
              <div className="space-y-2">
                <Label htmlFor={builtInSpec.selectId}>{t('settings.refineModel')}</Label>
                {builtInSpec.models.length === 1 ? (
                  <Input
                    id={builtInSpec.selectId}
                    readOnly
                    value={builtInSpec.models[0].label}
                    className="bg-muted text-secondary-foreground"
                  />
                ) : (
                  <Select
                    value={activeConnection.model}
                    onValueChange={(value) => {
                      if (builtInSpec.models.some((m) => m.id === value)) {
                        updateProviderField(provider, { model: value })
                      }
                    }}
                  >
                    <SelectTrigger
                      id={builtInSpec.selectId}
                      className="no-drag w-full cursor-pointer"
                    >
                      <SelectValue placeholder={builtInSpec.defaultModel} />
                    </SelectTrigger>
                    <SelectContent>
                      {builtInSpec.models.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          {model.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="customRefineModel">{t('settings.refineModel')}</Label>
                <Input
                  id="customRefineModel"
                  type="text"
                  value={config.llmRefine.custom.model}
                  onChange={(e) =>
                    updateProviderField('custom-compatible', { model: e.target.value })
                  }
                  placeholder={t('settings.refineModelPlaceholder')}
                  className="no-drag font-mono"
                />
              </div>
            )}
          </div>
          {builtInSpec ? (
            <p className="mt-2 text-xs text-muted-foreground wrap-anywhere">
              {t('settings.llmProviderHelp', { endpoint: activeConnection.endpoint })}
            </p>
          ) : (
            <div className="mt-4 space-y-2">
              <Label htmlFor="customRefineEndpoint">{t('settings.refineEndpoint')}</Label>
              <Input
                id="customRefineEndpoint"
                type="text"
                value={config.llmRefine.custom.endpoint}
                onChange={(e) =>
                  updateProviderField('custom-compatible', { endpoint: e.target.value })
                }
                onBlur={() =>
                  setConfig((prev) => ({
                    ...prev,
                    llmRefine: normalizeLLMRefineConfig({
                      ...prev.llmRefine,
                      custom: {
                        ...prev.llmRefine.custom,
                        endpoint: normalizeRefineBaseUrl(prev.llmRefine.custom.endpoint),
                      },
                    }),
                  }))
                }
                placeholder={t('settings.refineEndpointPlaceholder')}
                className="no-drag font-mono"
              />
            </div>
          )}
          {builtInSpec?.hasOAuthConnect && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleTokenDanceConnect()}
                disabled={connectingTokenDance}
                className="no-drag cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                {connectingTokenDance
                  ? t('settings.tokenDanceConnecting')
                  : t('settings.tokenDanceConnect')}
              </Button>
              <p className="min-w-0 flex-[1_1_240px] text-xs text-muted-foreground">
                {t('settings.tokenDanceConnectHelp')}
              </p>
            </div>
          )}
          <div className="mt-4 space-y-2">
            <Label htmlFor="refineApiKey">{t('settings.refineApiKey')}</Label>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-0 flex-[1_1_160px]">
                <Input
                  id="refineApiKey"
                  type={isApiKeyVisible ? 'text' : 'password'}
                  value={displayedApiKey}
                  onChange={(e) => updateProviderField(provider, { apiKey: e.target.value })}
                  onFocus={(event) => {
                    if (activeConnection.apiKey === STORED_SECRET_PLACEHOLDER)
                      event.currentTarget.select()
                  }}
                  placeholder={t(builtInSpec?.placeholderKey ?? 'settings.refineApiKeyPlaceholder')}
                  className="no-drag pr-10 font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleSecretVisibilityToggle()}
                  disabled={revealingSecretId === secretId}
                  aria-label={
                    isApiKeyVisible ? t('settings.hideRefineKey') : t('settings.showRefineKey')
                  }
                  className="no-drag cursor-pointer absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground"
                >
                  {isApiKeyVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void verifyRefineConnection(false)}
                disabled={testingRefine || !canTestRefine}
                className="no-drag h-9 cursor-pointer"
              >
                <Plug className="h-4 w-4" />
                {testingRefine
                  ? t('settings.testingRefineConnection')
                  : t('settings.testRefineConnection')}
              </Button>
            </div>
          </div>
          {refineValidationMessage && (
            <Alert variant="destructive" className="mt-4" data-testid="refine-validation-status">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{refineValidationMessage}</AlertDescription>
            </Alert>
          )}

          <InlineFeedback className="mt-3" status={refineTestStatus} testId="refine-test-status" />
        </SectionCard>

        <SectionCard
          icon={<Sparkles className="size-[18px]" />}
          title={t('settings.refineAndTranslation')}
          aside={
            !canTestRefine && (
              <span className="text-xs text-accent-foreground">
                {t('settings.result.refineConfigBeforeEnable')}
              </span>
            )
          }
        >
          <div className="divide-y">
            <div className="pb-4">
              <ToggleRow
                title={t('settings.llmRefineEnabled')}
                desc={t('settings.llmRefineEnabledHelp')}
                checked={normalizedRefine.enabled}
                disabled={testingRefine || !canTestRefine}
                onChange={(checked) => void handleFeatureToggle('refine', checked)}
              />
            </div>
            <div className="py-4">
              <ToggleRow
                title={t('settings.translateOutput')}
                desc={t('settings.translateOutputHelp')}
                checked={normalizedRefine.translateOutput}
                disabled={testingRefine || !canTestRefine}
                onChange={(checked) => void handleFeatureToggle('translateOutput', checked)}
              />
            </div>

            <div className="py-4">
              <ToggleRow
                title={t('settings.translation.enable')}
                desc={t('settings.translation.enableHelp', {
                  shortcut: formatHotkey(config.hotkey.translateKey, t('hotkey.notSet')),
                })}
                checked={config.translation.enabled}
                disabled={testingRefine || !canTestRefine}
                onChange={(checked) => void handleFeatureToggle('translation', checked)}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
              <Label htmlFor="targetLanguage">
                <Languages className="size-4 text-muted-foreground" />
                {t('settings.translation.targetLanguage')}
              </Label>
              <Select
                value={config.translation.targetLanguage}
                onValueChange={(targetLanguage) =>
                  setConfig((prev) => ({
                    ...prev,
                    translation: { ...prev.translation, targetLanguage },
                  }))
                }
              >
                <SelectTrigger
                  id="targetLanguage"
                  className="no-drag w-44 max-w-full cursor-pointer"
                >
                  <SelectValue placeholder="English" />
                </SelectTrigger>
                <SelectContent>
                  {TARGET_LANGUAGES.map((lang) => (
                    <SelectItem key={lang.value} value={lang.value}>
                      {t(`settings.translation.languages.${lang.value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </SectionCard>
      </>
    )
  },
)
LlmRefineSection.displayName = 'LlmRefineSection'
