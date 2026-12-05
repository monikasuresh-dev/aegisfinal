import { DETECTOR } from '@/lib/config'
import { clamp01, median, outOfRangeSuspicion } from '../stats'
import type { FaceRegion, SignalReading, VideoFeatures } from '../types'

/** Short window: these signals react within a second of a manipulation appearing. */
const WINDOW_MS = 700
const MIN_FRAMES = 4

function recent(samples: readonly VideoFeatures[], now: number, pick: (s: VideoFeatures) => number | null): number[] {
  const out: number[] = []
  for (const s of samples) {
    if (s.t < now - WINDOW_MS) continue
    const value = pick(s)
    if (value !== null) out.push(value)
  }
  return out
}

export function boundarySignal(samples: readonly VideoFeatures[], now: number): SignalReading {
  const base = { id: 'boundary', label: 'Face edge blending', modality: 'video' } as const
  const upper = recent(samples, now, (s) => s.boundaryUpper)
  const lower = recent(samples, now, (s) => s.boundaryLower)
  if (upper.length < MIN_FRAMES && lower.length < MIN_FRAMES) {
    return { ...base, regions: [], suspicion: 0, confidence: 0, detail: 'Looking for the face outline…' }
  }
  const [lo, hi] = DETECTOR.boundaryRatioRange
  const score = (values: number[]) => (values.length >= MIN_FRAMES ? outOfRangeSuspicion(median(values), lo, hi) : 0)
  const upperScore = score(upper)
  const lowerScore = score(lower)
  const suspicion = Math.max(upperScore, lowerScore)
  const regions: FaceRegion[] = []
  if (upperScore >= 0.4) regions.push('forehead')
  if (lowerScore >= 0.4) regions.push('jawline')
  const ratio = median(lowerScore >= upperScore ? lower : upper)
  return {
    ...base,
    regions,
    suspicion,
    confidence: 0.8,
    detail:
      suspicion < 0.4
        ? `Texture inside and outside the face outline matches (ratio ${ratio.toFixed(2)}).`
        : `The face looks ${ratio < lo ? 'smoother' : 'sharper'} than its surroundings (ratio ${ratio.toFixed(2)}), typical of a pasted face.`,
  }
}

export function skinSignal(samples: readonly VideoFeatures[], now: number): SignalReading {
  const base = { id: 'skin', label: 'Skin tone consistency', modality: 'video', regions: ['leftCheek', 'rightCheek'] } as const
  const values = recent(samples, now, (s) => s.skinDeltaE)
  if (values.length < MIN_FRAMES) return { ...base, suspicion: 0, confidence: 0, detail: 'Sampling skin tone…' }
  const deltaE = median(values)
  const max = DETECTOR.skinDeltaEMax
  const suspicion = clamp01((deltaE - 0.6 * max) / (0.8 * max))
  return {
    ...base,
    suspicion,
    confidence: 0.7,
    detail:
      suspicion < 0.5
        ? `Cheeks and forehead share one skin tone (ΔE ${deltaE.toFixed(1)}).`
        : `Cheeks and forehead differ in tone (ΔE ${deltaE.toFixed(1)}), as if from two different people.`,
  }
}
