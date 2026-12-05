'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '@/lib/ui/presentation'

interface RecorderOptions {
  maxSeconds: number
  onComplete: (recording: Blob) => void
}

interface ActiveRecording {
  recorder: MediaRecorder
  stream: MediaStream
  timer: ReturnType<typeof setInterval>
}

/**
 * Records a raw microphone clip. Browser voice processing is disabled because
 * echo cancellation and noise suppression would alter the voice being protected.
 */
export function useRecorder({ maxSeconds, onComplete }: RecorderOptions) {
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const activeRef = useRef<ActiveRecording | null>(null)
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  const release = useCallback(() => {
    const active = activeRef.current
    if (!active) return
    clearInterval(active.timer)
    active.stream.getTracks().forEach((track) => track.stop())
    activeRef.current = null
    setRecording(false)
  }, [])

  const stop = useCallback(() => {
    const active = activeRef.current
    if (active && active.recorder.state !== 'inactive') active.recorder.stop()
  }, [])

  const start = useCallback(async () => {
    if (activeRef.current) return
    setError(null)
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Recording is not supported in this browser. Upload a file instead.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      const recorder = new MediaRecorder(stream)
      const chunks: Blob[] = []
      const startedAt = performance.now()
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onstop = () => {
        release()
        if (chunks.length > 0) onCompleteRef.current(new Blob(chunks, { type: recorder.mimeType }))
      }
      const timer = setInterval(() => {
        const seconds = (performance.now() - startedAt) / 1000
        setElapsed(seconds)
        if (seconds >= maxSeconds) stop()
      }, 200)
      activeRef.current = { recorder, stream, timer }
      setElapsed(0)
      setRecording(true)
      recorder.start()
    } catch (err) {
      release()
      setError(errorMessage(err, 'Could not access the microphone.'))
    }
  }, [maxSeconds, release, stop])

  useEffect(() => () => {
    const active = activeRef.current
    if (!active) return
    active.recorder.onstop = null
    if (active.recorder.state !== 'inactive') active.recorder.stop()
    clearInterval(active.timer)
    active.stream.getTracks().forEach((track) => track.stop())
  }, [])

  return { recording, elapsed, error, start, stop }
}
