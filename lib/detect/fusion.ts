import { FUSION } from '@/lib/config'
import type { FaceRegion, Modality, SignalId, SignalReading } from './types'

/** Relative importance of each signal inside its modality. */
export const SIGNAL_WEIGHTS: Record<SignalId, number> = {
  boundary: 0.3,
  skin: 0.2,
  lipSync: 0.2,
  blink: 0.15,
  pulse: 0.15,
  voiceProsody: 0.6,
  voiceBandwidth: 0.4,
}

/** Share of the fused score taken from the single most suspicious trusted signal. */
const MAX_POOL_SHARE = 0.4
/** Signals at or above this suspicion (with enough confidence) are reported as flagged. */
export const FLAG_SUSPICION = 0.5
export const FLAG_CONFIDENCE = 0.3

export interface ModalityScore {
  score: number
  confidence: number
}

/** Confidence-weighted mean of suspicion for one modality. */
export function modalityScore(signals: readonly SignalReading[], modality: Modality): ModalityScore {
  let weighted = 0
  let evidence = 0
  let capacity = 0
  for (const s of signals) {
    if (s.modality !== modality) continue
    const w = SIGNAL_WEIGHTS[s.id]
    weighted += w * s.confidence * s.suspicion
    evidence += w * s.confidence
    capacity += w
  }
  return { score: evidence > 0 ? weighted / evidence : 0, confidence: capacity > 0 ? evidence / capacity : 0 }
}

export interface FusedScore {
  score: number
  confidence: number
}

/**
 * Late fusion: a confidence-weighted blend of the video and audio scores, mixed
 * with the strongest trusted signal so one clear tell is never averaged away.
 */
export function fuseSignals(signals: readonly SignalReading[]): FusedScore {
  const video = modalityScore(signals, 'video')
  const audio = modalityScore(signals, 'audio')
  const vw = FUSION.videoWeight * video.confidence
  const aw = FUSION.audioWeight * audio.confidence
  if (vw + aw === 0) return { score: 0, confidence: 0 }
  const blended = (vw * video.score + aw * audio.score) / (vw + aw)
  const strongest = signals.reduce((max, s) => (s.confidence >= FLAG_CONFIDENCE ? Math.max(max, s.suspicion * Math.min(1, s.confidence / 0.6)) : max), 0)
  return {
    score: (1 - MAX_POOL_SHARE) * blended + MAX_POOL_SHARE * strongest,
    confidence: (vw + aw) / (FUSION.videoWeight + FUSION.audioWeight),
  }
}

/** Logistic map from fused score (0–1) to a 0–100 risk. */
export function riskFromScore(score: number): number {
  return 100 / (1 + Math.exp(-FUSION.steepness * (score - FUSION.bias)))
}

export function isFlagged(signal: SignalReading): boolean {
  return signal.suspicion >= FLAG_SUSPICION && signal.confidence >= FLAG_CONFIDENCE
}

/** Highest suspicion per face region among flagged signals. */
export function flaggedRegions(signals: readonly SignalReading[]): Partial<Record<FaceRegion, number>> {
  const regions: Partial<Record<FaceRegion, number>> = {}
  for (const s of signals) {
    if (!isFlagged(s)) continue
    for (const region of s.regions) regions[region] = Math.max(regions[region] ?? 0, s.suspicion)
  }
  return regions
}

/**
 * Alert with hysteresis: it fires once risk stays ≥ `alertOn` for `alertOnHoldMs`
 * and clears only after risk stays ≤ `alertOff` for `alertOffHoldMs`, so the
 * banner never flickers on borderline readings.
 */
export class AlertLatch {
  private active = false
  private since: number | null = null

  update(risk: number, t: number, confident: boolean): boolean {
    const crossing = this.active ? risk <= FUSION.alertOff : risk >= FUSION.alertOn && confident
    if (!crossing) {
      this.since = null
      return this.active
    }
    this.since ??= t
    const hold = this.active ? FUSION.alertOffHoldMs : FUSION.alertOnHoldMs
    if (t - this.since >= hold) {
      this.active = !this.active
      this.since = null
    }
    return this.active
  }

  get isActive() {
    return this.active
  }

  reset() {
    this.active = false
    this.since = null
  }
}

/** Exponential moving average used to steady the displayed risk. */
export class Smoother {
  private value: number | null = null

  constructor(private readonly alpha: number = FUSION.emaAlpha) {}

  next(sample: number): number {
    this.value = this.value === null ? sample : this.alpha * sample + (1 - this.alpha) * this.value
    return this.value
  }

  reset() {
    this.value = null
  }
}
