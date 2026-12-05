import { DETECTOR, FUSION } from '@/lib/config'
import { AlertLatch, flaggedRegions, fuseSignals, isFlagged, riskFromScore, Smoother } from './fusion'
import { blinkSignal } from './signals/blink'
import { boundarySignal, skinSignal } from './signals/face-texture'
import { lipSyncSignal } from './signals/lip-sync'
import { pulseSignal } from './signals/pulse'
import { voiceBandwidthSignal, voiceProsodySignal } from './signals/voice'
import { SuspicionTimeline } from './timeline'
import type { AudioFeatures, DetectorOptions, DetectorSnapshot, DetectorStatus, FaceRegion, SignalReading, VideoFeatures } from './types'

const VIDEO_RETENTION_MS = DETECTOR.blinkWindowSec * 1000
const AUDIO_RETENTION_MS = 5_000
const PRESENCE_MS = 1_000

/**
 * Pure, framework-free detector: feed it per-frame video features and per-tick
 * audio features, then call `evaluate` for a fused, smoothed snapshot. It runs
 * unchanged in a Web Worker, on the main thread, or in unit tests.
 */
export class DetectorEngine {
  private video: VideoFeatures[] = []
  private audio: AudioFeatures[] = []
  private readonly smoother = new Smoother()
  private readonly latch = new AlertLatch()
  private readonly timeline = new SuspicionTimeline()
  private startedAt: number | null = null

  constructor(private options: DetectorOptions) {}

  setOptions(options: DetectorOptions) {
    this.options = options
  }

  pushVideo(features: VideoFeatures) {
    this.startedAt ??= features.t
    this.video.push(features)
    prune(this.video, features.t - VIDEO_RETENTION_MS)
  }

  pushAudio(features: AudioFeatures) {
    this.startedAt ??= features.t
    this.audio.push(features)
    prune(this.audio, features.t - AUDIO_RETENTION_MS)
  }

  signals(now: number): SignalReading[] {
    const faces = this.video.filter((v) => v.faceFound)
    const { audioMatchesFace, bandwidthReliable } = this.options
    return [
      boundarySignal(faces, now),
      skinSignal(faces, now),
      lipSyncSignal(faces, this.audio, now, audioMatchesFace),
      blinkSignal(faces, now),
      pulseSignal(faces, now),
      voiceProsodySignal(this.audio, now),
      voiceBandwidthSignal(this.audio, now, bandwidthReliable),
    ]
  }

  evaluate(now: number): DetectorSnapshot {
    const signals = this.signals(now)
    const fused = fuseSignals(signals)
    const confident = fused.confidence >= FUSION.minConfidence
    const risk = this.smoother.next(fused.confidence > 0 ? riskFromScore(fused.score) : 0)
    const alert = this.latch.update(risk, now, confident)
    const regions = flaggedRegions(signals)
    this.timeline.record(
      now,
      risk,
      signals.filter(isFlagged).map((s) => s.id),
      Object.keys(regions) as FaceRegion[],
    )
    const faceVisible = this.video.some((v) => v.faceFound && v.t >= now - PRESENCE_MS)
    const voiceActive = this.audio.some((a) => a.voiced && a.t >= now - PRESENCE_MS)
    return {
      t: now,
      risk,
      status: this.status(now, alert, confident, faceVisible || voiceActive),
      alert,
      confidence: fused.confidence,
      signals,
      regions,
      segments: this.timeline.segments(),
      history: this.timeline.history(),
      faceVisible,
      voiceActive,
    }
  }

  reset() {
    this.video = []
    this.audio = []
    this.smoother.reset()
    this.latch.reset()
    this.timeline.reset()
    this.startedAt = null
  }

  private status(now: number, alert: boolean, confident: boolean, present: boolean): DetectorStatus {
    if (alert) return 'alert'
    if (!present) return 'waiting'
    const warmingUp = this.startedAt === null || now - this.startedAt < DETECTOR.calibrationMs
    return warmingUp || !confident ? 'calibrating' : 'monitoring'
  }
}

function prune<T extends { t: number }>(items: T[], cutoff: number) {
  let drop = 0
  while (drop < items.length && items[drop].t < cutoff) drop++
  if (drop) items.splice(0, drop)
}
