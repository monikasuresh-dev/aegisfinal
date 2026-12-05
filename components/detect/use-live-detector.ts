'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createDetectorClient, type DetectorClient } from '@/lib/detect/client'
import {
  attachSource,
  createAudioTap,
  detachSource,
  playLoopedSamples,
  playVideo,
  type AttachedSource,
  type AudioTap,
} from '@/lib/detect/media-source'
import { startAudioLoop, startVideoLoop } from '@/lib/detect/sampling'
import { FaceSwapSimulator, synthesizeClonedVoice } from '@/lib/detect/simulator'
import { detectorOptionsFor, type DetectorSnapshot, type Point, type SourceKind } from '@/lib/detect/types'
import { extractVideoFeatures } from '@/lib/detect/video-features'
import type { PixelBuffer } from '@/lib/media/pixels'
import { loadFaceLandmarker } from '@/lib/ml/vision'
import { errorMessage } from '@/lib/ui/presentation'
import { useAlertLatency } from './use-alert-latency'

export type DetectorPhase = 'idle' | 'starting' | 'running'

/** The latest analysed frame, read by the stage on every animation frame without re-rendering React. */
export interface FrameState {
  landmarks: Point[] | null
  swapped: PixelBuffer | null
}

interface Session {
  client: DetectorClient
  source: AttachedSource
  tap: AudioTap | null
  timers: number[]
  startedAt: number
}

const CLONED_VOICE_SECONDS = 8

/**
 * Owns one detection session: attaches a camera, tab or file, feeds frames and
 * audio to the detector worker and exposes its snapshots plus the attack simulator.
 */
export function useLiveDetector() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const frameRef = useRef<FrameState>({ landmarks: null, swapped: null })
  const sessionRef = useRef<Session | null>(null)
  const simulatorRef = useRef(new FaceSwapSimulator())
  const simulateFaceRef = useRef(false)
  const voiceNodeRef = useRef<AudioBufferSourceNode | null>(null)

  const [phase, setPhase] = useState<DetectorPhase>('idle')
  const [source, setSource] = useState<SourceKind | null>(null)
  const [snapshot, setSnapshot] = useState<DetectorSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [simulateFace, setSimulateFaceState] = useState(false)
  const [simulateVoice, setSimulateVoiceState] = useState(false)
  const [sessionStartedAt, setSessionStartedAt] = useState<Date | null>(null)
  const [hasAudio, setHasAudio] = useState(false)
  const { latencyMs: alertLatencyMs, markInjected, clearInjection, resetLatency } = useAlertLatency(snapshot)

  const elapsed = useCallback(() => (sessionRef.current ? performance.now() - sessionRef.current.startedAt : 0), [])

  const stopVoice = useCallback(() => {
    voiceNodeRef.current?.stop()
    voiceNodeRef.current?.disconnect()
    voiceNodeRef.current = null
  }, [])

  const stop = useCallback(() => {
    const session = sessionRef.current
    sessionRef.current = null
    if (session) {
      session.timers.forEach((id) => clearInterval(id))
      session.client.stop()
      session.client.dispose()
      session.tap?.release()
    }
    voiceNodeRef.current = null
    if (videoRef.current) detachSource(videoRef.current, session?.source ?? null)
    frameRef.current = { landmarks: null, swapped: null }
    simulatorRef.current.reset()
    simulateFaceRef.current = false
    clearInjection()
    setSimulateFaceState(false)
    setSimulateVoiceState(false)
    setPhase('idle')
  }, [clearInjection])

  useEffect(() => stop, [stop])

  const handleFrame = useCallback(
    (client: DetectorClient, image: PixelBuffer, detected: Point[] | null) => {
      let frame = image
      let landmarks = detected
      let swapped: PixelBuffer | null = null
      if (simulateFaceRef.current && landmarks) {
        const result = simulatorRef.current.apply(image, landmarks)
        frame = result.image
        landmarks = result.landmarks
        swapped = result.image
      }
      frameRef.current = { landmarks, swapped }
      client.pushVideo(extractVideoFeatures(frame, landmarks, elapsed()))
    },
    [elapsed],
  )

  const start = useCallback(
    async (kind: SourceKind, file?: File) => {
      const video = videoRef.current
      if (!video || sessionRef.current) return
      setError(null)
      setSnapshot(null)
      resetLatency()
      setPhase('starting')
      setSource(kind)

      let attached: AttachedSource | null = null
      try {
        attached = await attachSource(video, kind, file)
        const landmarkerPromise = loadFaceLandmarker()
        await playVideo(video, kind)
        const landmarker = await landmarkerPromise

        const client = createDetectorClient(setSnapshot, (message) => setError(message))
        client.start(detectorOptionsFor(kind))
        const tap = createAudioTap(video, kind, attached.stream)
        setHasAudio(!!tap)

        const session: Session = { client, source: attached, tap, timers: [], startedAt: performance.now() }
        sessionRef.current = session
        setSessionStartedAt(new Date())
        const isActive = () => sessionRef.current === session

        session.timers.push(
          startVideoLoop({ video, landmarker, isActive, onFrame: (image, landmarks) => handleFrame(client, image, landmarks) }),
        )
        if (tap) {
          session.timers.push(
            startAudioLoop({
              analyser: tap.analyser,
              isActive,
              onSamples: (samples) => client.pushAudio(elapsed(), samples, tap.context.sampleRate),
            }),
          )
        }
        setPhase('running')
      } catch (err) {
        detachSource(video, attached)
        sessionRef.current = null
        setPhase('idle')
        setSource(null)
        setError(errorMessage(err, 'The detector could not start.'))
      }
    },
    [elapsed, handleFrame, resetLatency],
  )

  const setSimulateFace = useCallback(
    (on: boolean) => {
      simulateFaceRef.current = on
      if (!on) simulatorRef.current.reset()
      if (on) markInjected(elapsed())
      setSimulateFaceState(on)
    },
    [elapsed, markInjected],
  )

  const setSimulateVoice = useCallback(
    (on: boolean) => {
      const tap = sessionRef.current?.tap ?? null
      stopVoice()
      if (on && tap) {
        voiceNodeRef.current = playLoopedSamples(tap, synthesizeClonedVoice(CLONED_VOICE_SECONDS, tap.context.sampleRate))
      }
      if (on) markInjected(elapsed())
      setSimulateVoiceState(on && !!tap)
    },
    [elapsed, markInjected, stopVoice],
  )

  useEffect(() => {
    if (!simulateFace && !simulateVoice) clearInjection()
  }, [simulateFace, simulateVoice, clearInjection])

  return {
    videoRef,
    frameRef,
    phase,
    source,
    snapshot,
    error,
    hasAudio,
    sessionStartedAt,
    alertLatencyMs,
    simulateFace,
    simulateVoice,
    start,
    stop,
    setSimulateFace,
    setSimulateVoice,
  }
}
