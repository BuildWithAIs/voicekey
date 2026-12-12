import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleStreamingAudioEnd, initProcessor } from './processor'
import { AccessibilityError } from '../text-injector'

const mocks = vi.hoisted(() => ({
  session: { id: 'current', status: 'processing', duration: 1500 },
  finish: vi.fn(),
  refine: vi.fn(),
  add: vi.fn(),
  inject: vi.fn(),
  error: vi.fn(),
  show: vi.fn(),
  clear: vi.fn(),
  hide: vi.fn(),
  translating: false,
}))
vi.mock('electron', () => ({ app: {} }))
vi.mock('../asr-provider', () => ({}))
vi.mock('./converter', () => ({}))
vi.mock('../i18n', () => ({ t: (key: string) => key }))
vi.mock('../notification', () => ({ showNotification: vi.fn() }))
vi.mock('../history-manager', () => ({ historyManager: { add: mocks.add } }))
vi.mock('../streaming-asr-manager', () => ({ finishStreamingASRSession: mocks.finish }))
vi.mock('../text-injector', () => ({
  AccessibilityError: class extends Error {},
  textInjector: { injectText: mocks.inject },
}))
vi.mock('../window/overlay', () => ({
  hideOverlay: mocks.hide,
  updateOverlay: vi.fn(),
  showOverlay: mocks.show,
  showErrorAndHide: mocks.error,
}))
vi.mock('./session-manager', () => ({
  getCurrentSession: () => mocks.session,
  updateSession: vi.fn(),
  clearSession: mocks.clear,
  failRecordingSession: vi.fn(),
}))

const finish = () => handleStreamingAudioEnd({ sessionId: 'current', sequence: 1 })

describe('dictation outcomes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.session = { id: 'current', status: 'processing', duration: 1500 }
    mocks.translating = false
    mocks.finish.mockResolvedValue('original')
    mocks.refine.mockResolvedValue('edited')
    initProcessor({
      getRefineService: () => ({
        isEnabled: () => true,
        hasValidConfig: () => true,
        isDictationTranslationEnabled: () => mocks.translating,
        refineText: mocks.refine,
        refreshRemoteGlossary: vi.fn(),
        testConnection: vi.fn(),
      }),
    })
  })

  it('saves and inserts the same final text once', async () => {
    await finish()
    expect(mocks.add).toHaveBeenCalledExactlyOnceWith({ text: 'edited', duration: 1500 })
    expect(mocks.inject).toHaveBeenCalledExactlyOnceWith('edited')
    expect(mocks.show).toHaveBeenCalledWith({ status: 'success', transcript: 'edited' })
  })

  it('keeps a failed translation in history without writing the wrong language', async () => {
    mocks.translating = true
    mocks.refine.mockRejectedValueOnce(new Error()).mockResolvedValueOnce('  ')
    await finish()
    expect(mocks.add).toHaveBeenCalledWith({ text: 'original', duration: 1500 })
    expect(mocks.error).toHaveBeenCalledWith('hud.translationSaved')
    mocks.add.mockImplementationOnce(() => {
      throw new Error()
    })
    await finish()
    expect(mocks.error).toHaveBeenCalledWith('hud.translationLost')
    expect(mocks.inject).not.toHaveBeenCalled()
    expect(mocks.show).not.toHaveBeenCalled()
    expect(mocks.clear).toHaveBeenCalledTimes(2)
  })

  it('makes cleanup fallback visible and discards cancelled results', async () => {
    mocks.refine.mockRejectedValueOnce(new Error())
    await finish()
    expect(mocks.inject).toHaveBeenCalledWith('original')
    expect(mocks.error).toHaveBeenCalledWith('hud.refinementSkipped', 2500)
    mocks.refine.mockImplementationOnce(() => {
      mocks.session.status = 'error'
      return 'late'
    })
    await finish()
    expect(mocks.add).toHaveBeenCalledOnce()
    expect(mocks.inject).toHaveBeenCalledOnce()
    expect(mocks.show).not.toHaveBeenCalled()
  })

  it('explains recovery only when a history record exists', async () => {
    mocks.inject.mockRejectedValue(new Error())
    await finish()
    expect(mocks.error).toHaveBeenCalledWith('hud.injectionFailed')
    mocks.add.mockImplementationOnce(() => {
      throw new Error()
    })
    await finish()
    expect(mocks.error).toHaveBeenCalledWith('hud.injectionLost')
    mocks.inject.mockRejectedValueOnce(new AccessibilityError())
    await finish()
    expect(mocks.error).toHaveBeenCalledWith('errors.accessibilityRequired')
    expect(mocks.show).not.toHaveBeenCalled()
  })

  it('explains silence but quietly ignores an accidental tap', async () => {
    mocks.finish.mockResolvedValue(' ')
    await finish()
    expect(mocks.error).toHaveBeenCalledWith('hud.noSpeech', 2500)
    mocks.session.duration = 75
    await finish()
    expect(mocks.error).toHaveBeenCalledOnce()
    expect(mocks.hide).toHaveBeenCalledOnce()
    expect(mocks.add).not.toHaveBeenCalled()
    expect(mocks.inject).not.toHaveBeenCalled()
  })
})
