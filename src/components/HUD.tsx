import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlertCircle, Check, LoaderCircle, Mic, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { OverlayFrame, OverlayProcessingStage } from '../../electron/shared/types'
import { cn } from '../lib/utils'
import { Waveform } from './Waveform'

const PROCESSING_LABELS: Record<OverlayProcessingStage, string> = {
  transcribing: 'hud.transcribing',
  refining: 'hud.refining',
  translating: 'hud.translating',
}

function elapsed(startedAt: number) {
  return Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
}

function RecordingTime({ startedAt }: { startedAt: number }) {
  const [seconds, setSeconds] = useState(() => elapsed(startedAt))
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(elapsed(startedAt)), 1000)
    return () => window.clearInterval(timer)
  }, [startedAt])
  return (
    <time className="hud-time" dateTime={`PT${seconds}S`}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </time>
  )
}

function Transcript({ text, live }: { text: string; live: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (element && live) element.scrollTop = element.scrollHeight
  }, [text, live])
  return (
    <p className="hud-transcript" ref={ref} dir="auto">
      {text}
      {live && <span className="hud-caret" aria-hidden="true" />}
    </p>
  )
}

function HUDCard({ frame }: { frame: OverlayFrame }) {
  const { t } = useTranslation()
  const { status, message, processingStage, transcript, id, startedAt } = frame
  const recording = status === 'recording'
  const processing = status === 'processing'
  const error = status === 'error'
  const success = status === 'success'
  const preview = (recording || processing) && transcript
  const label = recording
    ? t('hud.listening')
    : processing
      ? message || t(processingStage ? PROCESSING_LABELS[processingStage] : 'hud.thinking')
      : error
        ? message || t('hud.errorFallback')
        : message || t('hud.injected')
  const action = t(error ? 'hud.dismiss' : 'hud.cancel')
  const cardRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card || window.electronAPI.platform !== 'linux') return
    // Linux lacks mouse forwarding. Keep only the visible surface interactive.
    const observer = new ResizeObserver(() => {
      window.electronAPI.setOverlayBounds(
        id,
        card.offsetLeft,
        card.offsetTop,
        card.offsetWidth,
        card.offsetHeight,
      )
    })
    observer.observe(card)
    return () => observer.disconnect()
  }, [id])
  const hoveredRef = useRef(false)
  const setHover = (next: boolean) => {
    if (hoveredRef.current === next) return
    hoveredRef.current = next
    window.electronAPI.setOverlayHover(id, next)
  }

  return (
    <div
      className={cn('hud-card', (preview || (recording && message)) && 'hud-expanded')}
      ref={cardRef}
      data-status={status}
      onMouseEnter={() => setHover(true)}
      onMouseMove={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {preview && (
        <Transcript text={preview} live={recording || processingStage === 'transcribing'} />
      )}
      {recording && message && !preview && <p className="hud-note">{message}</p>}
      <div className="hud-row">
        <span className="hud-icon" aria-hidden="true">
          {recording && <Mic size={17} strokeWidth={2.1} />}
          {processing && (
            <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" />
          )}
          {success && <Check size={16} strokeWidth={2.6} />}
          {error && <AlertCircle size={19} />}
        </span>
        {recording ? (
          <>
            <span className="sr-only" role="status">
              {label}
            </span>
            <Waveform />
            <RecordingTime startedAt={startedAt} />
          </>
        ) : success && transcript ? (
          <div className="hud-result" role="status">
            <span className="sr-only">{label}</span>
            <Transcript text={transcript} live={false} />
          </div>
        ) : (
          <span className="hud-label" role={error ? 'alert' : 'status'}>
            {label}
          </span>
        )}
        {!success && (
          <button
            type="button"
            className="hud-cancel"
            title={action}
            aria-label={action}
            onClick={() => void window.electronAPI.cancelSession(id)}
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  )
}

export function HUD() {
  const [frame, setFrame] = useState<OverlayFrame | null>(null)
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.add('overlay-html')
    const syncTheme = (event: StorageEvent) => {
      if (event.key === 'vk-theme') root.classList.toggle('dark', event.newValue === 'dark')
    }
    window.addEventListener('storage', syncTheme)
    return () => {
      root.classList.remove('overlay-html')
      window.removeEventListener('storage', syncTheme)
    }
  }, [])
  useEffect(() => window.electronAPI.onOverlayUpdate(setFrame), [])

  return <div className="hud-anchor">{frame && <HUDCard key={frame.id} frame={frame} />}</div>
}
