import { DETECTOR } from '@/lib/config'
import { hann, powerSpectrum } from '@/lib/dsp/fft'
import { clamp01, detrend, resampleUniform, std } from '../stats'
import type { SignalReading, VideoFeatures } from '../types'

const RATE_HZ = 15
const FFT_SIZE = 256
const PEAK_HALF_WIDTH_HZ = 0.15

export interface PulseEstimate {
  snrDb: number
  bpm: number
}

/**
 * Remote photoplethysmography with the POS projection (Wang et al., 2017):
 * a real face shows a faint colour pulse from blood flow; most face swaps and
 * replayed frames do not. Returns null when there is not enough signal.
 */
export function estimatePulse(samples: readonly VideoFeatures[], windowEnd: number): PulseEstimate | null {
  const start = windowEnd - DETECTOR.rppgWindowSec * 1000
  const valid = samples.filter((s) => s.skinRgb && s.t >= start)
  if (valid.length < RATE_HZ * 2) return null
  const times = valid.map((s) => s.t)
  const channel = (c: 0 | 1 | 2) => resampleUniform(times, valid.map((s) => s.skinRgb![c]), times[0], times.at(-1)!, RATE_HZ)
  const [r, g, b] = [channel(0), channel(1), channel(2)]
  if (r.length < RATE_HZ * 2) return null

  const normalise = (x: Float64Array) => {
    let m = 0
    for (const v of x) m += v
    m /= x.length || 1
    return x.map((v) => (m > 0 ? v / m - 1 : 0))
  }
  const [rn, gn, bn] = [normalise(r), normalise(g), normalise(b)]
  const s1 = gn.map((v, i) => v - bn[i])
  const s2 = gn.map((v, i) => v + bn[i] - 2 * rn[i])
  const alpha = std(s2) > 0 ? std(s1) / std(s2) : 0
  const h = detrend(s1.map((v, i) => v + alpha * s2[i]))

  const window = hann(h.length)
  const spectrum = powerSpectrum(h, FFT_SIZE, window)
  const binHz = RATE_HZ / FFT_SIZE
  const [lo, hi] = DETECTOR.rppgBandHz
  const kLo = Math.ceil(lo / binHz)
  const kHi = Math.min(spectrum.length - 1, Math.floor(hi / binHz))
  let peak = kLo
  for (let k = kLo; k <= kHi; k++) if (spectrum[k] > spectrum[peak]) peak = k

  const halfWidth = Math.max(1, Math.round(PEAK_HALF_WIDTH_HZ / binHz))
  const isSignal = (k: number) => Math.abs(k - peak) <= halfWidth || Math.abs(k - 2 * peak) <= halfWidth
  let signal = 0
  let noise = 0
  for (let k = kLo; k <= Math.min(spectrum.length - 1, kHi * 2); k++) {
    if (isSignal(k)) signal += spectrum[k]
    else if (k <= kHi) noise += spectrum[k]
  }
  if (signal <= 0) return { snrDb: -20, bpm: peak * binHz * 60 }
  return { snrDb: 10 * Math.log10(signal / Math.max(noise, 1e-20)), bpm: peak * binHz * 60 }
}

export function pulseSignal(samples: readonly VideoFeatures[], now: number): SignalReading {
  const base = { id: 'pulse', label: 'Blood-flow pulse', modality: 'video', regions: ['forehead', 'leftCheek', 'rightCheek'] } as const
  const estimate = estimatePulse(samples, now)
  if (!estimate) return { ...base, suspicion: 0, confidence: 0, detail: 'Collecting a few seconds of skin colour…' }
  const windowMs = DETECTOR.rppgWindowSec * 1000
  const covered = samples.filter((s) => s.skinRgb && s.t >= now - windowMs)
  const coverage = covered.length ? clamp01((covered.at(-1)!.t - covered[0].t) / windowMs) : 0
  const suspicion = clamp01(0.5 + (DETECTOR.rppgMinSnrDb - estimate.snrDb) / 6)
  return {
    ...base,
    suspicion,
    // Webcam pulse is fragile under motion and poor light, so it never carries full weight.
    confidence: 0.6 * coverage,
    detail:
      suspicion < 0.5
        ? `Pulse found near ${Math.round(estimate.bpm)} BPM (signal ${estimate.snrDb.toFixed(1)} dB).`
        : `No clear pulse in the skin colour (signal ${estimate.snrDb.toFixed(1)} dB).`,
  }
}
