import { AUDIO_SHIELD } from '@/lib/config'
import { fft, hann } from '@/lib/dsp/fft'
import { mulberry32 } from '@/lib/dsp/prng'
import { cosineSimilarity, snrDb } from './metrics'
import { speakerEmbedding } from './speaker-features'

/** Approximate Bark critical-band edges in Hz. */
const BARK_EDGES = [
  0, 100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400, 5300, 6400,
  7700, 9500, 12000, 15500, 24000,
]
const BAND_COUNT = BARK_EDGES.length - 1

/** Indices of the Bark bands whose gain the speaker-targeted optimiser may change. */
export const STEERABLE_BANDS: readonly number[] = Array.from({ length: BAND_COUNT }, (_, b) => b).filter(
  (b) => BARK_EDGES[b + 1] > AUDIO_SHIELD.steerBandHz[0] && BARK_EDGES[b] < AUDIO_SHIELD.steerBandHz[1],
)

/** Outside the focus band the noise is attenuated ~34 dB: speech energy there is far higher. */
const OUT_OF_FOCUS_GAIN = 0.02
/** Periodic Hann² summed at 75% overlap equals 1.5: normalises the overlap-add synthesis. */
const OLA_NORM = 1.5

export interface AudioCloakOptions {
  /** Source of the noise phases. Pass a seeded PRNG for reproducible output. */
  random?: () => number
  /** Extra gain in dB for each entry of `STEERABLE_BANDS`, on top of the masking baseline. */
  steeringDb?: ArrayLike<number>
}

export interface AudioCloakResult {
  samples: Float32Array
  snrDb: number
  /** Share of the added energy that falls in the speaker-timbre focus band. */
  focusBandShare: number
}

function bandIndexPerBin(bins: number, binHz: number): Int16Array {
  const bandOf = new Int16Array(bins)
  for (let k = 0; k < bins; k++) {
    const hz = k * binHz
    let b = 0
    while (b < BARK_EDGES.length - 2 && hz >= BARK_EDGES[b + 1]) b++
    bandOf[k] = b
  }
  return bandOf
}

function bandAmplitudes(steeringDb: ArrayLike<number> | undefined): Float64Array {
  const gains = new Float64Array(BAND_COUNT).fill(1)
  if (!steeringDb) return gains
  const [lo, hi] = AUDIO_SHIELD.steerRangeDb
  STEERABLE_BANDS.forEach((band, i) => {
    gains[band] = 10 ** (Math.max(lo, Math.min(hi, steeringDb[i] ?? 0)) / 20)
  })
  return gains
}

/**
 * Psychoacoustically masked noise: per STFT frame, estimates a simplified masking
 * threshold from Bark-band energy and synthesises random-phase noise just below
 * it, concentrated in the 2–7 kHz band and shaped by the optional per-band steering.
 */
export function maskedNoise(input: Float32Array, sampleRate: number, options: AudioCloakOptions = {}): Float32Array {
  const random = options.random ?? Math.random
  const { fftSize: size, hop, maskingOffsetDb, injectBelowMaskDb, focusBandHz } = AUDIO_SHIELD
  const window = hann(size)
  const bins = size / 2 + 1
  const binHz = sampleRate / size
  const bandOf = bandIndexPerBin(bins, binHz)
  const steering = bandAmplitudes(options.steeringDb)
  const noiseGain = 10 ** ((maskingOffsetDb + injectBelowMaskDb) / 10)
  const noise = new Float32Array(input.length)
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const bandEnergy = new Float64Array(BAND_COUNT)
  const bandBins = new Float64Array(BAND_COUNT)
  const threshold = new Float64Array(BAND_COUNT)

  for (let start = -size + hop; start < input.length; start += hop) {
    re.fill(0)
    im.fill(0)
    for (let i = 0; i < size; i++) {
      const n = start + i
      if (n >= 0 && n < input.length) re[i] = input[n] * window[i]
    }
    fft(re, im)
    bandEnergy.fill(0)
    bandBins.fill(0)
    for (let k = 0; k < bins; k++) {
      bandEnergy[bandOf[k]] += re[k] * re[k] + im[k] * im[k]
      bandBins[bandOf[k]]++
    }
    for (let b = 0; b < BAND_COUNT; b++) {
      const own = bandBins[b] ? bandEnergy[b] / bandBins[b] : 0
      // Simple spreading: neighbouring bands mask at -6 dB.
      const left = b > 0 && bandBins[b - 1] ? (bandEnergy[b - 1] / bandBins[b - 1]) * 0.25 : 0
      const right = b < BAND_COUNT - 1 && bandBins[b + 1] ? (bandEnergy[b + 1] / bandBins[b + 1]) * 0.25 : 0
      threshold[b] = Math.max(own, left, right) * noiseGain
    }
    re.fill(0)
    im.fill(0)
    for (let k = 1; k < bins - 1; k++) {
      const hz = k * binHz
      const inFocus = hz >= focusBandHz[0] && hz <= focusBandHz[1]
      const band = bandOf[k]
      const magnitude = Math.sqrt(threshold[band]) * (inFocus ? 1 : OUT_OF_FOCUS_GAIN) * steering[band]
      const phase = 2 * Math.PI * random()
      re[k] = magnitude * Math.cos(phase)
      im[k] = magnitude * Math.sin(phase)
      re[size - k] = re[k]
      im[size - k] = -im[k]
    }
    fft(re, im, true)
    for (let i = 0; i < size; i++) {
      const n = start + i
      if (n >= 0 && n < input.length) noise[n] += (re[i] * window[i]) / OLA_NORM
    }
  }
  return noise
}

/**
 * Adds masked noise and enforces the SNR floor, so the protected clip always
 * sounds unchanged to listeners regardless of how the steering shaped the noise.
 */
export function cloakAudio(input: Float32Array, sampleRate: number, options: AudioCloakOptions = {}): AudioCloakResult {
  const noise = maskedNoise(input, sampleRate, options)
  let signalEnergy = 0
  let noiseEnergy = 0
  for (let i = 0; i < input.length; i++) {
    signalEnergy += input[i] * input[i]
    noiseEnergy += noise[i] * noise[i]
  }
  const rawSnr = noiseEnergy > 0 ? 10 * Math.log10(signalEnergy / noiseEnergy) : Number.POSITIVE_INFINITY
  // Spend exactly the perceptual budget: the noise keeps its masked spectral shape and
  // is levelled to the SNR target, louder where the mask allowed headroom, never above it.
  const scale = Number.isFinite(rawSnr) ? 10 ** ((rawSnr - AUDIO_SHIELD.targetSnrDb - 0.5) / 20) : 0

  const samples = new Float32Array(input.length)
  for (let i = 0; i < input.length; i++) samples[i] = Math.max(-1, Math.min(1, input[i] + noise[i] * scale))
  return { samples, snrDb: snrDb(input, samples), focusBandShare: focusShare(noise, sampleRate) }
}

function focusShare(noise: Float32Array, sampleRate: number) {
  const size = 4096
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const len = Math.min(size, noise.length)
  const offset = Math.max(0, Math.floor(noise.length / 2 - len / 2))
  for (let i = 0; i < len; i++) re[i] = noise[offset + i]
  fft(re, im)
  let total = 0
  let focus = 0
  for (let k = 1; k < size / 2; k++) {
    const e = re[k] * re[k] + im[k] * im[k]
    total += e
    const hz = (k * sampleRate) / size
    if (hz >= AUDIO_SHIELD.focusBandHz[0] && hz <= AUDIO_SHIELD.focusBandHz[1]) focus += e
  }
  return total ? focus / total : 0
}

export interface VoiceCloakProgress {
  iteration: number
  total: number
  /** Speaker-feature similarity of the working excerpt to the original voice. */
  similarity: number
}

export interface VoiceCloakOptions {
  random?: () => number
  iterations?: number
  onProgress?: (progress: VoiceCloakProgress) => void
}

export interface VoiceCloakResult extends AudioCloakResult {
  /** Speaker-feature similarity of the full protected clip to the original (1 = identical voice features). */
  speakerSimilarity: number
  /** Similarity the unsteered masked noise alone would have reached, for comparison. */
  baselineSimilarity: number
  steeringDb: Float32Array
  iterationsRun: number
}

function centredExcerpt(samples: Float32Array, sampleRate: number): Float32Array {
  const length = Math.min(samples.length, Math.round(AUDIO_SHIELD.workingSeconds * sampleRate))
  const start = Math.floor((samples.length - length) / 2)
  return samples.subarray(start, start + length)
}

const clampDb = (value: number) => Math.max(AUDIO_SHIELD.steerRangeDb[0], Math.min(AUDIO_SHIELD.steerRangeDb[1], value))

/**
 * Speaker-targeted cloak: a black-box SPSA search over per-band noise gains that
 * pushes the clip's speaker embedding away from the original voice while the
 * masking threshold and SNR floor keep the change inaudible.
 */
export function cloakVoice(input: Float32Array, sampleRate: number, options: VoiceCloakOptions = {}): VoiceCloakResult {
  const random = options.random ?? Math.random
  const iterations = options.iterations ?? AUDIO_SHIELD.iterations
  const phaseSeed = Math.floor(random() * 2 ** 32)
  const excerpt = centredExcerpt(input, sampleRate)
  const reference = speakerEmbedding(excerpt, sampleRate)
  const score = (steeringDb: Float32Array) =>
    cosineSimilarity(
      reference,
      speakerEmbedding(cloakAudio(excerpt, sampleRate, { random: mulberry32(phaseSeed), steeringDb }).samples, sampleRate),
    )

  let theta = new Float32Array(STEERABLE_BANDS.length)
  let best = score(theta)
  const unsteered = best
  let iterationsRun = 0
  options.onProgress?.({ iteration: 0, total: iterations, similarity: best })

  for (let t = 1; t <= iterations; t++) {
    const delta = Float32Array.from(theta, () => (random() < 0.5 ? -1 : 1))
    const plus = Float32Array.from(theta, (v, i) => clampDb(v + AUDIO_SHIELD.spsaStepDb * delta[i]))
    const minus = Float32Array.from(theta, (v, i) => clampDb(v - AUDIO_SHIELD.spsaStepDb * delta[i]))
    const fPlus = score(plus)
    const fMinus = score(minus)
    const direction = Math.sign(fPlus - fMinus) || 1
    const next = Float32Array.from(theta, (v, i) => clampDb(v - AUDIO_SHIELD.spsaLearningRateDb * direction * delta[i]))
    for (const [value, candidate] of [
      [fPlus, plus],
      [fMinus, minus],
      [score(next), next],
    ] as const) {
      if (value < best) {
        best = value
        theta = candidate
      }
    }
    iterationsRun = t
    options.onProgress?.({ iteration: t, total: iterations, similarity: best })
  }

  const cloaked = cloakAudio(input, sampleRate, { random: mulberry32(phaseSeed), steeringDb: theta })
  const fullReference = speakerEmbedding(input, sampleRate)
  return {
    ...cloaked,
    speakerSimilarity: cosineSimilarity(fullReference, speakerEmbedding(cloaked.samples, sampleRate)),
    baselineSimilarity: unsteered,
    steeringDb: theta,
    iterationsRun,
  }
}
