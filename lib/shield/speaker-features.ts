import { SPEAKER_FEATURES } from '@/lib/config'
import { fft, hann } from '@/lib/dsp/fft'
import { cosineSimilarity } from './metrics'

/**
 * Speaker-identity proxy. Voice-cloning systems (GE2E, ECAPA-TDNN, the speaker
 * encoders inside YourTTS / XTTS / RVC) all start from a log-mel spectrogram and
 * summarise it over time. This module computes the same representation and its
 * first two moments per band, which is the classic "statistics pooling" speaker
 * embedding. It lets the shield measure, without shipping a cloning model, how far
 * the cloak moves the features a cloner would learn your voice from.
 */

const hzToMel = (hz: number) => 2595 * Math.log10(1 + hz / 700)
const melToHz = (mel: number) => 700 * (10 ** (mel / 2595) - 1)

export interface MelBank {
  /** Per band: first FFT bin, and the triangular weights starting at that bin. */
  bands: { start: number; weights: Float64Array }[]
  fftSize: number
}

const melBankCache = new Map<string, MelBank>()

export function melFilterBank(sampleRate: number, fftSize: number, count: number, lowHz: number, highHz: number): MelBank {
  const key = `${sampleRate}:${fftSize}:${count}:${lowHz}:${highHz}`
  const cached = melBankCache.get(key)
  if (cached) return cached

  const top = Math.min(highHz, sampleRate / 2)
  const lowMel = hzToMel(lowHz)
  const step = (hzToMel(top) - lowMel) / (count + 1)
  const binOf = (hz: number) => (hz * fftSize) / sampleRate
  const bands: MelBank['bands'] = []
  for (let m = 0; m < count; m++) {
    const left = binOf(melToHz(lowMel + m * step))
    const centre = binOf(melToHz(lowMel + (m + 1) * step))
    const right = binOf(melToHz(lowMel + (m + 2) * step))
    const start = Math.max(1, Math.floor(left))
    const end = Math.min(fftSize / 2, Math.ceil(right))
    const weights = new Float64Array(Math.max(1, end - start + 1))
    for (let k = start; k <= end; k++) {
      const w = k <= centre ? (k - left) / (centre - left || 1) : (right - k) / (right - centre || 1)
      weights[k - start] = Math.max(0, w)
    }
    bands.push({ start, weights })
  }
  const bank = { bands, fftSize }
  melBankCache.set(key, bank)
  return bank
}

/** Log-mel energies (natural log) of every analysis frame, row-major `frames × bands`. */
export function logMelFrames(samples: Float32Array, sampleRate: number): { values: Float64Array; frames: number } {
  const { fftSize, hopSeconds, bands: count, lowHz, highHz } = SPEAKER_FEATURES
  const hop = Math.max(1, Math.round(hopSeconds * sampleRate))
  const bank = melFilterBank(sampleRate, fftSize, count, lowHz, highHz)
  const window = hann(fftSize)
  const frames = Math.max(0, Math.floor((samples.length - fftSize) / hop) + 1)
  const values = new Float64Array(frames * count)
  const re = new Float64Array(fftSize)
  const im = new Float64Array(fftSize)
  const power = new Float64Array(fftSize / 2 + 1)

  for (let f = 0; f < frames; f++) {
    const offset = f * hop
    for (let i = 0; i < fftSize; i++) re[i] = samples[offset + i] * window[i]
    im.fill(0)
    fft(re, im)
    for (let k = 0; k <= fftSize / 2; k++) power[k] = re[k] * re[k] + im[k] * im[k]
    for (let b = 0; b < count; b++) {
      const { start, weights } = bank.bands[b]
      let energy = 0
      for (let i = 0; i < weights.length; i++) energy += weights[i] * power[start + i]
      values[f * count + b] = Math.log(energy + 1e-10)
    }
  }
  return { values, frames }
}

let dctCache: { bands: number; coefficients: number; basis: Float64Array } | null = null

/** Orthonormal DCT-II basis rows 1..coefficients (c0, overall loudness, is dropped). */
function cepstralBasis(bands: number, coefficients: number): Float64Array {
  if (dctCache?.bands === bands && dctCache.coefficients === coefficients) return dctCache.basis
  const basis = new Float64Array(coefficients * bands)
  for (let c = 0; c < coefficients; c++) {
    for (let b = 0; b < bands; b++) {
      basis[c * bands + b] = Math.sqrt(2 / bands) * Math.cos((Math.PI * (c + 1) * (b + 0.5)) / bands)
    }
  }
  dctCache = { bands, coefficients, basis }
  return basis
}

/**
 * Statistics-pooled MFCC speaker embedding over voiced frames: the mean of
 * cepstral coefficients c1…cN (vocal-tract timbre) followed by their standard
 * deviation (articulation dynamics). c0 is excluded so loudness does not count.
 */
export function speakerEmbedding(samples: Float32Array, sampleRate: number): Float32Array {
  const { bands, cepstra } = SPEAKER_FEATURES
  const { values, frames } = logMelFrames(samples, sampleRate)
  const embedding = new Float32Array(cepstra * 2)
  if (frames === 0) return embedding

  const frameEnergy = new Float64Array(frames)
  let loudest = Number.NEGATIVE_INFINITY
  for (let f = 0; f < frames; f++) {
    let sum = 0
    for (let b = 0; b < bands; b++) sum += values[f * bands + b]
    frameEnergy[f] = sum / bands
    loudest = Math.max(loudest, frameEnergy[f])
  }
  const gate = loudest - SPEAKER_FEATURES.voicedRangeNepers
  const basis = cepstralBasis(bands, cepstra)
  const mean = new Float64Array(cepstra)
  const sq = new Float64Array(cepstra)
  let used = 0
  for (let f = 0; f < frames; f++) {
    if (frameEnergy[f] < gate) continue
    used++
    for (let c = 0; c < cepstra; c++) {
      let v = 0
      for (let b = 0; b < bands; b++) v += basis[c * bands + b] * values[f * bands + b]
      mean[c] += v
      sq[c] += v * v
    }
  }
  if (used === 0) return embedding

  for (let c = 0; c < cepstra; c++) {
    mean[c] /= used
    embedding[c] = mean[c]
    embedding[cepstra + c] = Math.sqrt(Math.max(0, sq[c] / used - mean[c] * mean[c]))
  }
  return embedding
}

/** Cosine similarity between the speaker embeddings of two clips (1 = same voice features). */
export function speakerSimilarity(a: Float32Array, b: Float32Array, sampleRate: number): number {
  return cosineSimilarity(speakerEmbedding(a, sampleRate), speakerEmbedding(b, sampleRate))
}
