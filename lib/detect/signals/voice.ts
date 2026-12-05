import { DETECTOR } from '@/lib/config'
import { clamp01, lowValueSuspicion, median } from '../stats'
import type { AudioFeatures, SignalReading } from '../types'

const WINDOW_MS = 1_500
const MIN_VOICED_FRAMES = 6
/** High-band level (dB re speech band) of full-band speech vs. a band-limited vocoder. */
const HIGH_BAND_NATURAL_DB = -40
const HIGH_BAND_SYNTHETIC_DB = -55

function voicedFrames(audio: readonly AudioFeatures[], now: number) {
  return audio.filter((a) => a.voiced && a.t >= now - WINDOW_MS)
}

export function voiceProsodySignal(audio: readonly AudioFeatures[], now: number): SignalReading {
  const base = { id: 'voiceProsody', label: 'Voice micro-variation', modality: 'audio', regions: [] } as const
  const frames = voicedFrames(audio, now).filter((a) => a.jitterPct !== null && a.shimmerPct !== null)
  if (frames.length < MIN_VOICED_FRAMES) return { ...base, suspicion: 0, confidence: 0, detail: 'Listening for voiced speech…' }
  const jitter = median(frames.map((a) => a.jitterPct!))
  const shimmer = median(frames.map((a) => a.shimmerPct!))
  // Twice the natural minimum → 0, zero perturbation → 1.
  const jitterScore = lowValueSuspicion(jitter, 0, 2 * DETECTOR.pitchJitterMinPct)
  const shimmerScore = lowValueSuspicion(shimmer, 0, 2 * DETECTOR.shimmerMinPct)
  const suspicion = (jitterScore + shimmerScore) / 2
  return {
    ...base,
    suspicion,
    confidence: 0.85 * clamp01(frames.length / (MIN_VOICED_FRAMES * 2)),
    detail:
      suspicion < 0.5
        ? `Natural voice wobble (jitter ${jitter.toFixed(2)}%, shimmer ${shimmer.toFixed(1)}%).`
        : `Unnaturally steady voice (jitter ${jitter.toFixed(2)}%, shimmer ${shimmer.toFixed(1)}%), typical of synthesis.`,
  }
}

export function voiceBandwidthSignal(audio: readonly AudioFeatures[], now: number, bandwidthReliable: boolean): SignalReading {
  const base = { id: 'voiceBandwidth', label: 'Voice bandwidth', modality: 'audio', regions: [] } as const
  const frames = voicedFrames(audio, now).filter((a) => a.highBandDb !== null)
  if (frames.length < MIN_VOICED_FRAMES) {
    const lowRate = audio.length > 0 && audio.at(-1)!.sampleRate / 2 <= DETECTOR.hfCutoffHz * 1.25
    return {
      ...base,
      suspicion: 0,
      confidence: 0,
      detail: lowRate ? 'The audio sample rate is too low to measure bandwidth.' : 'Listening for voiced speech…',
    }
  }
  const level = median(frames.map((a) => a.highBandDb!))
  const suspicion = lowValueSuspicion(level, HIGH_BAND_SYNTHETIC_DB, HIGH_BAND_NATURAL_DB)
  const khz = (DETECTOR.hfCutoffHz / 1000).toFixed(0)
  return {
    ...base,
    suspicion,
    // Call codecs also cut high frequencies, so this is weak evidence on shared tabs.
    confidence: (bandwidthReliable ? 0.6 : 0.25) * clamp01(frames.length / (MIN_VOICED_FRAMES * 2)),
    detail:
      suspicion < 0.5
        ? `Full-band voice with energy above ${khz} kHz (${level.toFixed(0)} dB).`
        : `Almost nothing above ${khz} kHz (${level.toFixed(0)} dB): a sign of a voice-cloning vocoder or heavy compression.`,
  }
}
