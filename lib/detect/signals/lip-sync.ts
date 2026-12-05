import { DETECTOR } from '@/lib/config'
import { clamp01, correlation, resampleUniform, std } from '../stats'
import type { AudioFeatures, SignalReading, VideoFeatures } from '../types'

const WINDOW_MS = 4_000
const RATE_HZ = 20
const MIN_VOICED_SHARE = 0.25
const STILL_MOUTH_STD = 0.012

export interface LipSyncStats {
  bestCorrelation: number
  lagMs: number
  voicedShare: number
  mouthStd: number
}

/**
 * Cross-correlates mouth opening with the loudness envelope over the last 4 s,
 * allowing ± `lipSyncMaxLagMs` for capture latency. Real speech keeps the two
 * tightly coupled; dubbed or cloned audio does not.
 */
export function measureLipSync(video: readonly VideoFeatures[], audio: readonly AudioFeatures[], now: number): LipSyncStats | null {
  const start = now - WINDOW_MS
  const mouth = video.filter((s) => s.mouthOpen !== null && s.t >= start)
  const sound = audio.filter((s) => s.t >= start)
  if (mouth.length < 10 || sound.length < 20) return null
  const from = Math.max(mouth[0].t, sound[0].t)
  const to = Math.min(mouth.at(-1)!.t, sound.at(-1)!.t)
  if (to - from < 2_000) return null

  const mouthSeries = resampleUniform(mouth.map((s) => s.t), mouth.map((s) => s.mouthOpen!), from, to, RATE_HZ)
  const envelope = resampleUniform(sound.map((s) => s.t), sound.map((s) => s.rms), from, to, RATE_HZ)
  const voicedShare = sound.filter((s) => s.voiced).length / sound.length
  const maxLag = Math.round((DETECTOR.lipSyncMaxLagMs / 1000) * RATE_HZ)
  let best = -1
  let bestLag = 0
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const a = mouthSeries.subarray(Math.max(0, lag), mouthSeries.length + Math.min(0, lag))
    const b = envelope.subarray(Math.max(0, -lag), envelope.length + Math.min(0, -lag))
    const r = correlation(a, b)
    if (r > best) {
      best = r
      bestLag = lag
    }
  }
  return { bestCorrelation: best, lagMs: (bestLag * 1000) / RATE_HZ, voicedShare, mouthStd: std(mouthSeries) }
}

export function lipSyncSignal(
  video: readonly VideoFeatures[],
  audio: readonly AudioFeatures[],
  now: number,
  audioMatchesFace: boolean,
): SignalReading {
  const base = { id: 'lipSync', label: 'Lip sync', modality: 'video', regions: ['mouth'] } as const
  const stats = measureLipSync(video, audio, now)
  if (!stats || stats.voicedShare < MIN_VOICED_SHARE) {
    return { ...base, suspicion: 0, confidence: 0, detail: 'Waiting for someone to speak…' }
  }
  // In a shared call tab the voice may belong to another participant.
  const sourceTrust = audioMatchesFace ? 1 : 0.5
  const confidence = 0.8 * sourceTrust * clamp01(stats.voicedShare * 2)
  if (stats.mouthStd < STILL_MOUTH_STD) {
    return { ...base, suspicion: 0.9, confidence, detail: 'A voice is speaking but the lips are not moving.' }
  }
  const min = DETECTOR.lipSyncMinCorrelation
  const suspicion = clamp01((min + 0.25 - stats.bestCorrelation) / 0.5)
  return {
    ...base,
    suspicion,
    confidence,
    detail:
      suspicion < 0.5
        ? `Lips follow the voice (correlation ${stats.bestCorrelation.toFixed(2)}).`
        : `Lips and voice are out of step (correlation ${stats.bestCorrelation.toFixed(2)}).`,
  }
}
