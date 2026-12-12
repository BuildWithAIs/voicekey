import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'
import { IPC_CHANNELS, type OverlayFrame } from '../../shared/types'
import {
  destroyOverlayWindow,
  handleOverlayCancel,
  isCurrentOverlay,
  overlayReady,
  sendAudioLevel,
  setOverlayHover,
  setOverlayBounds,
  hideOverlay,
  showErrorAndHide,
  showOverlay,
  updateOverlay,
} from './overlay'

const windowMock = vi.hoisted(() => ({
  options: vi.fn(),
  setPosition: vi.fn(),
  setShape: vi.fn(),
  isDestroyed: () => false,
  webContents: { on: vi.fn(), send: vi.fn() },
  setVisibleOnAllWorkspaces: vi.fn(),
  setIgnoreMouseEvents: vi.fn(),
  loadFile: vi.fn(),
  on: vi.fn(),
  showInactive: vi.fn(),
  hide: vi.fn(),
  close: vi.fn(),
}))

vi.mock('electron', () => ({
  BrowserWindow: class {
    constructor(options: unknown) {
      windowMock.options(options)
      Object.assign(this, windowMock)
    }
  },
  screen: {
    getCursorScreenPoint: () => ({ x: -500, y: 50 }),
    getDisplayNearestPoint: () => ({ workArea: { x: -1920, y: 32, width: 1920, height: 1080 } }),
    getPrimaryDisplay: () => ({ workArea: { x: -1920, y: 32, width: 1920, height: 1080 } }),
  },
}))
vi.mock('../env', () => ({
  VITE_DEV_SERVER_URL: undefined,
  getMainDist: () => '/app/dist-electron',
  getRendererDist: () => '/app/dist',
}))

const sender = windowMock.webContents as unknown as WebContents
function lastFrame(): OverlayFrame {
  return windowMock.webContents.send.mock.lastCall?.[1] as OverlayFrame
}

describe('HUD feedback lifetime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    destroyOverlayWindow()
    vi.useRealTimers()
  })

  it('shows the final transcript without focusing and hides after 800 ms', () => {
    const state = { status: 'success', transcript: '最终输入结果。' } as const
    showOverlay(state)
    overlayReady(sender)
    expect(windowMock.webContents.send).toHaveBeenCalledWith(
      IPC_CHANNELS.OVERLAY_UPDATE,
      expect.objectContaining(state),
    )
    expect(windowMock.showInactive).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(799)
    expect(windowMock.hide).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(windowMock.hide).toHaveBeenCalledOnce()
  })

  it('does not let a previous success timer hide a new recording', () => {
    showOverlay({ status: 'success' })
    overlayReady(sender)
    vi.advanceTimersByTime(500)
    showOverlay({ status: 'recording' })
    vi.advanceTimersByTime(4000)
    expect(windowMock.hide).not.toHaveBeenCalled()
  })

  it('cancels an old error timer when a new processing state arrives', () => {
    showOverlay({ status: 'recording' })
    overlayReady(sender)
    showErrorAndHide('Test error')
    updateOverlay({ status: 'processing', processingStage: 'transcribing' })
    vi.advanceTimersByTime(4000)
    expect(windowMock.hide).not.toHaveBeenCalled()
  })

  it('cancels the automatic hide when explicitly dismissed', () => {
    showOverlay({ status: 'success' })
    overlayReady(sender)
    hideOverlay()
    vi.advanceTimersByTime(2000)
    expect(windowMock.hide).toHaveBeenCalledOnce()
  })

  it('does not let a destroyed window timer hide its replacement', () => {
    showOverlay({ status: 'success' })
    overlayReady(sender)
    destroyOverlayWindow()
    showOverlay({ status: 'recording' })
    vi.advanceTimersByTime(4000)
    expect(windowMock.hide).not.toHaveBeenCalled()
  })

  it('presents an error before any recording, with time to read after a slow cold start', () => {
    showErrorAndHide('Missing model')
    overlayReady({} as WebContents)
    vi.advanceTimersByTime(5000)
    expect(windowMock.showInactive).not.toHaveBeenCalled()
    expect(windowMock.hide).not.toHaveBeenCalled()
    overlayReady(sender)
    overlayReady(sender)
    expect(windowMock.showInactive).toHaveBeenCalledOnce()
    expect(lastFrame()).toMatchObject({ status: 'error', message: 'Missing model' })
    vi.advanceTimersByTime(3500)
    expect(windowMock.hide).toHaveBeenCalledOnce()
  })

  it('dismisses errors without cancelling work and ignores stale clicks', async () => {
    const cancel = vi.fn(async () => {})
    showErrorAndHide('Test')
    overlayReady(sender)
    const errorId = lastFrame().id
    await handleOverlayCancel(sender, errorId, cancel)
    expect(windowMock.hide).toHaveBeenCalledOnce()
    showOverlay({ status: 'processing', processingStage: 'translating' })
    await handleOverlayCancel(sender, errorId, cancel)
    expect(cancel).not.toHaveBeenCalled()
    await handleOverlayCancel(sender, lastFrame().id, cancel)
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('replays the latest partial on subscription and preserves the recording clock', () => {
    const start = Date.now()
    showOverlay({ status: 'recording' })
    vi.advanceTimersByTime(1500)
    updateOverlay({ status: 'recording', transcript: 'partial' })
    expect(windowMock.webContents.send).not.toHaveBeenCalled()
    overlayReady(sender)
    const first = lastFrame()
    expect(first).toMatchObject({ startedAt: start, transcript: 'partial' })
    updateOverlay({ status: 'processing', processingStage: 'refining' })
    expect(lastFrame().id).toBe(first.id)
    expect(windowMock.options).toHaveBeenCalledWith(
      expect.objectContaining({ x: -1184, y: 908, focusable: false }),
    )
    showOverlay({ status: 'recording' })
    expect(windowMock.setPosition).toHaveBeenCalledWith(-1184, 908)
    expect(isCurrentOverlay(sender, first.id)).toBe(false)
    expect(isCurrentOverlay({} as WebContents, lastFrame().id)).toBe(false)
  })

  it('keeps a cancelled cold start hidden and ignores late updates', () => {
    showOverlay({ status: 'recording' })
    hideOverlay()
    overlayReady(sender)
    updateOverlay({ status: 'processing' })
    expect(windowMock.showInactive).not.toHaveBeenCalled()
    expect(windowMock.webContents.send).not.toHaveBeenCalled()
  })

  it.each([{ transcript: 'result' }, { message: 'Translated' }])(
    'never captures clicks or extends a success when the cursor crosses it (%o)',
    (result) => {
      showOverlay({ status: 'success', ...result })
      overlayReady(sender)
      const id = lastFrame().id
      windowMock.setIgnoreMouseEvents.mockClear()
      vi.advanceTimersByTime(490)
      setOverlayHover(sender, id, true)
      setOverlayHover(sender, id, false)
      setOverlayHover(sender, id, true)
      expect(windowMock.setIgnoreMouseEvents).not.toHaveBeenCalled()
      vi.advanceTimersByTime(309)
      expect(windowMock.hide).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(windowMock.hide).toHaveBeenCalledOnce()
    },
  )

  it('protects error reading time and resets mouse handling after hover and dismissal', () => {
    showErrorAndHide('Missing model')
    overlayReady(sender)
    const id = lastFrame().id
    setOverlayHover(sender, id, true)
    vi.advanceTimersByTime(4000)
    expect(windowMock.hide).not.toHaveBeenCalled()
    setOverlayHover(sender, id, false)
    vi.advanceTimersByTime(1000)
    expect(windowMock.hide).toHaveBeenCalledOnce()
    expect(windowMock.webContents.send).toHaveBeenLastCalledWith(IPC_CHANNELS.OVERLAY_UPDATE, null)
    expect(isCurrentOverlay(sender, id)).toBe(false)
    setOverlayHover(sender, id, true)
    expect(windowMock.setIgnoreMouseEvents).toHaveBeenLastCalledWith(true, { forward: true })
  })

  it('limits Linux hit testing to the current card and rejects invalid rectangles', () => {
    const platform = vi.spyOn(process, 'platform', 'get').mockReturnValue('linux')
    try {
      showOverlay({ status: 'recording' })
      overlayReady(sender)
      const id = lastFrame().id
      const rect = { x: 90, y: 98, width: 268, height: 48 }
      setOverlayBounds(sender, id + 1, rect)
      setOverlayBounds(sender, id, { ...rect, x: -1 })
      setOverlayBounds(sender, id, { ...rect, width: 448 })
      setOverlayBounds(sender, id, { ...rect, y: NaN })
      expect(windowMock.setShape).not.toHaveBeenCalled()
      setOverlayBounds(sender, id, rect)
      expect(windowMock.setShape).toHaveBeenCalledWith([rect])
      expect(windowMock.setIgnoreMouseEvents).toHaveBeenLastCalledWith(false)
      showOverlay({ status: 'success', transcript: 'result' })
      setOverlayBounds(sender, lastFrame().id, rect)
      expect(windowMock.setIgnoreMouseEvents).toHaveBeenLastCalledWith(true)
    } finally {
      platform.mockRestore()
    }
  })

  it('only forwards finite levels during recording and clamps outliers', () => {
    showOverlay({ status: 'recording' })
    overlayReady(sender)
    windowMock.webContents.send.mockClear()
    sendAudioLevel(Infinity)
    sendAudioLevel('bad')
    sendAudioLevel(5)
    expect(windowMock.webContents.send).toHaveBeenCalledExactlyOnceWith(
      IPC_CHANNELS.OVERLAY_AUDIO_LEVEL,
      1,
    )
    updateOverlay({ status: 'processing' })
    windowMock.webContents.send.mockClear()
    sendAudioLevel(0.25)
    expect(windowMock.webContents.send).not.toHaveBeenCalled()
  })
})
