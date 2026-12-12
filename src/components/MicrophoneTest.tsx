import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AudioLines, Square } from 'lucide-react'
import { Button } from './ui/button'

export function MicrophoneTest({ deviceId }: { deviceId?: string }) {
  const { t } = useTranslation()
  const [testing, setTesting] = useState(false)
  const [level, setLevel] = useState(0)
  const [message, setMessage] = useState('')
  const cleanupRef = useRef<() => void>(() => undefined)
  const generationRef = useRef(0)

  const stop = useCallback(() => {
    generationRef.current += 1
    cleanupRef.current()
    cleanupRef.current = () => undefined
    setTesting(false)
    setLevel(0)
    setMessage('')
  }, [])

  useEffect(() => {
    return () => {
      generationRef.current += 1
      cleanupRef.current()
      cleanupRef.current = () => undefined
    }
  }, [])

  const start = async () => {
    stop()
    const token = generationRef.current
    setTesting(true)
    setMessage('')
    try {
      if ((await window.electronAPI.getSessionStatus()) !== 'idle') {
        throw new Error(t('errors.asrBusy'))
      }
      if (token !== generationRef.current) return
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { exact: deviceId } } : true,
      })
      if (token !== generationRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const context = new AudioContext()
      cleanupRef.current = () => {
        stream.getTracks().forEach((track) => track.stop())
        void context.close()
      }
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      setMessage(stream.getAudioTracks()[0]?.label || t('settings.microphone.systemDefault'))
      const interval = setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        setLevel(
          Math.min(
            1,
            Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length) * 5,
          ),
        )
      }, 50)
      const poll = setInterval(() => {
        void window.electronAPI
          .getSessionStatus()
          .then((status) => {
            if (token === generationRef.current && status !== 'idle') stop()
          })
          .catch(() => {
            if (token === generationRef.current) stop()
          })
      }, 250)
      const timeout = setTimeout(stop, 10_000)
      const release = cleanupRef.current
      cleanupRef.current = () => {
        clearInterval(interval)
        clearInterval(poll)
        clearTimeout(timeout)
        release()
      }
      await context.resume()
    } catch (error) {
      if (token !== generationRef.current) return
      stop()
      setMessage(error instanceof Error ? error.message : t('common.unknownError'))
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <div className="min-w-0 flex-[1_1_200px]">
        <div className="text-sm font-medium">{t('settings.microphone.level')}</div>
        {message && (
          <p
            className="mt-0.5 text-xs leading-relaxed text-muted-foreground wrap-anywhere"
            role="status"
          >
            {message}
          </p>
        )}
      </div>
      <div className="ml-auto flex w-full items-center justify-end gap-4 min-[820px]:w-[52%] min-[820px]:max-w-[360px]">
        <div
          role="meter"
          aria-label={t('settings.microphone.level')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(level * 100)}
          className="flex h-3 flex-1 gap-[3px]"
        >
          {Array.from({ length: 28 }, (_, index) => (
            <span
              key={index}
              className={
                index < level * 28 ? 'flex-1 rounded-sm bg-primary' : 'flex-1 rounded-sm bg-input'
              }
            />
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => (testing ? stop() : void start())}>
          {testing ? <Square className="size-3.5" /> : <AudioLines className="size-4" />}
          {t(testing ? 'settings.microphone.stopTest' : 'settings.microphone.test')}
        </Button>
      </div>
    </div>
  )
}
