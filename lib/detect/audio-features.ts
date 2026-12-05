import { DETECTOR } from '@/lib/config'
import { hann, nextPow2, powerSpectrum } from '@/lib/dsp/fft'
import type { AudioFeatures } from './types'

const MIN_PITCH_HZ = 70
const MAX_PITCH_HZ = 400
const SILENCE_RMS = 0.008
/** YIN aperiodicity threshold: lower values mean a cleaner periodic (voiced) frame. */
const YIN_THRESHOLD = 0.2
const SPEECH_BAND_LOW_HZ = 80
const MIN_CYCLES = 4

const windowCache = new Map<number, Float64Array>()
function cachedHann(size: number) {
  let window = windowCache.get(size)
  if (!window) {
    window = hann(size)
    windowCache.set(size, window)
  }
  return window
}

export function rms(samples: Float32Array): number {
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  return samples.length ? Math.sqrt(sum / samples.length) : 0
}

/**
 * YIN fundamental-frequency estimator (de Cheveigné & Kawahara, 2002).
 * Returns the period in samples (sub-sample precision) or null when unvoiced.
 */
export function estimatePeriod(samples: Float32Array, sampleRate: number): number | null {
  const minLag = Math.floor(sampleRate / MAX_PITCH_HZ)
  const maxLag = Math.min(Math.floor(sampleRate / MIN_PITCH_HZ), Math.floor(samples.length / 2))
  if (maxLag <= minLag + 2) return null
  const width = samples.length - maxLag
  const diff = new Float64Array(maxLag + 2)
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    let sum = 0
    for (let i = 0; i < width; i++) {
      const d = samples[i] - samples[i + lag]
      sum += d * d
    }
    diff[lag] = sum
  }
  // Cumulative-mean-normalised difference.
  let running = 0
  const cmnd = new Float64Array(maxLag + 2)
  cmnd[0] = 1
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    running += diff[lag]
    cmnd[lag] = running > 0 ? (diff[lag] * lag) / running : 1
  }
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (cmnd[lag] < YIN_THRESHOLD) {
      while (lag + 1 <= maxLag && cmnd[lag + 1] < cmnd[lag]) lag++
      return lag + parabolicOffset(cmnd[lag - 1], cmnd[lag], cmnd[lag + 1])
    }
  }
  return null
}

function parabolicOffset(left: number, centre: number, right: number): number {
  const denom = left - 2 * centre + right
  return denom === 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / denom))
}

/** Two cascaded one-pole low-passes: keeps the fundamental so cycle peaks are well defined. */
function smoothForCycles(samples: Float32Array, sampleRate: number, cutoffHz = 900): Float32Array {
  const a = Math.exp((-2 * Math.PI * cutoffHz) / sampleRate)
  const out = new Float32Array(samples.length)
  let s1 = 0
  let s2 = 0
  for (let i = 0; i < samples.length; i++) {
    s1 = (1 - a) * samples[i] + a * s1
    s2 = (1 - a) * s1 + a * s2
    out[i] = s2
  }
  return out
}

export interface CyclePerturbation {
  jitterPct: number
  shimmerPct: number
  cycles: number
}

/**
 * Local jitter (cycle-to-cycle period change) and shimmer (cycle-to-cycle peak
 * amplitude change), as used in clinical voice analysis. Natural voices carry
 * small, irregular perturbations; many vocoders and TTS engines are smoother.
 */
export function cyclePerturbation(samples: Float32Array, sampleRate: number, period: number): CyclePerturbation | null {
  const smooth = smoothForCycles(samples, sampleRate)
  const peaks: { position: number; amplitude: number }[] = []
  // Skip the filter's warm-up, then anchor on the largest peak of the first period.
  let start = Math.ceil(period)
  let best = start
  for (let i = start; i < start + period && i < smooth.length; i++) if (smooth[i] > smooth[best]) best = i
  let expected = best
  while (expected + 1 < smooth.length) {
    const lo = Math.max(1, Math.floor(expected - period * 0.2))
    const hi = Math.min(smooth.length - 2, Math.ceil(expected + period * 0.2))
    if (lo >= hi) break
    let index = lo
    for (let i = lo; i <= hi; i++) if (smooth[i] > smooth[index]) index = i
    const position = index + parabolicOffset(smooth[index - 1], smooth[index], smooth[index + 1])
    peaks.push({ position, amplitude: smooth[index] })
    expected = position + period
    start = index
  }
  if (peaks.length < MIN_CYCLES + 1) return null

  let periodDelta = 0
  let periodSum = 0
  let ampDelta = 0
  let ampSum = 0
  const periods: number[] = []
  for (let i = 1; i < peaks.length; i++) periods.push(peaks[i].position - peaks[i - 1].position)
  for (let i = 0; i < periods.length; i++) {
    periodSum += periods[i]
    if (i > 0) periodDelta += Math.abs(periods[i] - periods[i - 1])
  }
  for (let i = 0; i < peaks.length; i++) {
    ampSum += Math.abs(peaks[i].amplitude)
    if (i > 0) ampDelta += Math.abs(peaks[i].amplitude - peaks[i - 1].amplitude)
  }
  const meanPeriod = periodSum / periods.length
  const meanAmp = ampSum / peaks.length
  if (meanPeriod <= 0 || meanAmp <= 0) return null
  return {
    jitterPct: (100 * (periodDelta / (periods.length - 1))) / meanPeriod,
    shimmerPct: (100 * (ampDelta / (peaks.length - 1))) / meanAmp,
    cycles: peaks.length,
  }
}

/** High-band energy (cutoff → min(Nyquist, 16 kHz)) relative to the speech band, in dB. */
export function highBandDb(samples: Float32Array, sampleRate: number): number | null {
  const nyquist = sampleRate / 2
  if (nyquist <= DETECTOR.hfCutoffHz * 1.25) return null
  const size = nextPow2(samples.length)
  const spectrum = powerSpectrum(samples, size, samples.length === size ? cachedHann(size) : undefined)
  const binHz = sampleRate / size
  const cutoff = Math.round(DETECTOR.hfCutoffHz / binHz)
  const low = Math.max(1, Math.round(SPEECH_BAND_LOW_HZ / binHz))
  const top = Math.min(spectrum.length - 1, Math.round(Math.min(nyquist, 16_000) / binHz))
  let speech = 0
  let high = 0
  for (let k = low; k < cutoff; k++) speech += spectrum[k]
  for (let k = cutoff; k <= top; k++) high += spectrum[k]
  if (speech <= 0) return null
  return 10 * Math.log10((high + 1e-20) / speech)
}

/** Measures one analysis frame (≈ 40 ms) of microphone or call audio. */
export function analyzeAudioFrame(samples: Float32Array, sampleRate: number, t: number): AudioFeatures {
  const level = rms(samples)
  const base: AudioFeatures = {
    t,
    rms: level,
    voiced: false,
    pitchHz: null,
    jitterPct: null,
    shimmerPct: null,
    highBandDb: null,
    sampleRate,
  }
  if (level < SILENCE_RMS) return base
  const period = estimatePeriod(samples, sampleRate)
  if (period === null) return { ...base, highBandDb: highBandDb(samples, sampleRate) }
  const perturbation = cyclePerturbation(samples, sampleRate, period)
  return {
    ...base,
    voiced: true,
    pitchHz: sampleRate / period,
    jitterPct: perturbation?.jitterPct ?? null,
    shimmerPct: perturbation?.shimmerPct ?? null,
    highBandDb: highBandDb(samples, sampleRate),
  }
}
