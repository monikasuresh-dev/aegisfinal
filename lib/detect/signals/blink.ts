import { DETECTOR } from '@/lib/config'
import { clamp01, median, std } from '../stats'
import type { SignalReading, VideoFeatures } from '../types'

/** Below this eye-aspect standard deviation the eyes are effectively frozen. */
const FROZEN_EYE_STD = 0.004
const MIN_SPAN_MS = 2_000
/** Eyes must reopen this far above the threshold before a new blink can start. */
const REOPEN_MARGIN = 0.03

export interface BlinkStats {
  blinks: number
  spanMs: number
  perMinute: number
  eyeStd: number
}

/** Counts blinks with hysteresis and an adaptive threshold for naturally narrow eyes. */
export function countBlinks(samples: readonly VideoFeatures[], now: number): BlinkStats | null {
  const start = now - DETECTOR.blinkWindowSec * 1000
  const series = samples.filter((s) => s.eyeAspect !== null && s.t >= start)
  if (series.length < 10) return null
  const values = series.map((s) => s.eyeAspect!)
  const threshold = Math.min(DETECTOR.earBlinkThreshold, 0.75 * median(values))
  let closed = false
  let blinks = 0
  for (const value of values) {
    if (!closed && value < threshold) {
      closed = true
      blinks++
    } else if (closed && value > threshold + REOPEN_MARGIN) {
      closed = false
    }
  }
  const spanMs = series.at(-1)!.t - series[0].t
  return { blinks, spanMs, perMinute: spanMs > 0 ? (blinks * 60_000) / spanMs : 0, eyeStd: std(values) }
}

export function blinkSignal(samples: readonly VideoFeatures[], now: number): SignalReading {
  const base = { id: 'blink', label: 'Natural blinking', modality: 'video', regions: ['eyes'] } as const
  const stats = countBlinks(samples, now)
  if (!stats || stats.spanMs < MIN_SPAN_MS) return { ...base, suspicion: 0, confidence: 0, detail: 'Watching the eyes…' }

  if (stats.eyeStd < FROZEN_EYE_STD) {
    return {
      ...base,
      suspicion: 0.95,
      confidence: 0.85 * clamp01(stats.spanMs / 4_000),
      detail: 'The eyes are completely static, which real faces never are.',
    }
  }
  const minRate = DETECTOR.minBlinksPerMinute
  const suspicion = clamp01((minRate - stats.perMinute) / minRate)
  return {
    ...base,
    suspicion,
    confidence: 0.8 * clamp01(stats.spanMs / (DETECTOR.blinkWindowSec * 1000)),
    detail: `${stats.blinks} blink${stats.blinks === 1 ? '' : 's'} in ${Math.round(stats.spanMs / 1000)} s (${stats.perMinute.toFixed(1)} per minute).`,
  }
}
