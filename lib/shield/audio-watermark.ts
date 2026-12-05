import { AUDIO_WATERMARK } from '@/lib/config'
import { bitsToBytes, bytesToBits, fromHex, toHex } from '@/lib/crypto/encoding'
import { fft, hann, nextPow2 } from '@/lib/dsp/fft'
import type { WatermarkReading } from '@/lib/provenance/verdict'

const { payloadBits, decay, segmentSeconds, transitionSeconds, minPeakZ } = AUDIO_WATERMARK

function delaysFor(sampleRate: number) {
  const scale = sampleRate / 48_000
  return [Math.round(AUDIO_WATERMARK.delay0 * scale), Math.round(AUDIO_WATERMARK.delay1 * scale)] as const
}

/**
 * Echo hiding: each 0.125 s segment gets a faint echo at delay d0 (bit 0) or d1
 * (bit 1). Segments cross-fade so there are no clicks. The 64-bit payload repeats.
 */
export function embedAudioWatermark(input: Float32Array, sampleRate: number, payloadHex: string): Float32Array {
  const bits = bytesToBits(fromHex(payloadHex), payloadBits)
  const [d0, d1] = delaysFor(sampleRate)
  const segment = Math.round(segmentSeconds * sampleRate)
  const fade = Math.max(1, Math.round(transitionSeconds * sampleRate))
  const out = new Float32Array(input.length)
  for (let n = 0; n < input.length; n++) {
    const seg = Math.floor(n / segment)
    const pos = n - seg * segment
    const current = bits[seg % payloadBits]
    let mix = current
    // Raised-cosine cross-fade from the previous bit over the first `fade` samples.
    if (seg > 0 && pos < fade) {
      const previous = bits[(seg - 1) % payloadBits]
      const w = 0.5 - 0.5 * Math.cos((Math.PI * pos) / fade)
      mix = previous * (1 - w) + current * w
    }
    const e0 = n >= d0 ? input[n - d0] : 0
    const e1 = n >= d1 ? input[n - d1] : 0
    out[n] = Math.max(-1, Math.min(1, input[n] + decay * ((1 - mix) * e0 + mix * e1)))
  }
  return out
}

export interface AudioWatermarkReading extends WatermarkReading {
  segments: number
  meanPeakZ: number
}

/** Real cepstrum of a frame: IFFT(log|FFT(x)|). */
function cepstrum(frame: Float32Array, size: number, window: Float64Array): Float64Array {
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  for (let i = 0; i < frame.length; i++) re[i] = frame[i] * window[i]
  fft(re, im)
  for (let k = 0; k < size; k++) {
    re[k] = Math.log(Math.sqrt(re[k] * re[k] + im[k] * im[k]) + 1e-9)
    im[k] = 0
  }
  fft(re, im, true)
  return re
}

/** Blind detection from cepstral peaks at the two echo delays. */
export function detectAudioWatermark(samples: Float32Array, sampleRate: number): AudioWatermarkReading {
  const [d0, d1] = delaysFor(sampleRate)
  const segment = Math.round(segmentSeconds * sampleRate)
  const segments = Math.floor(samples.length / segment)
  const none = { detected: false, id: null, confidence: 0, segments, meanPeakZ: 0 }
  if (segments < 4) return none

  const size = nextPow2(segment)
  const window = hann(segment)
  const soft = new Float64Array(payloadBits)
  const seen = new Uint16Array(payloadBits)
  let zSum = 0
  let voiced = 0
  for (let s = 0; s < segments; s++) {
    const frame = samples.subarray(s * segment, (s + 1) * segment)
    let energy = 0
    for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i]
    if (energy / frame.length < 1e-7) continue // silence carries no echo
    const c = cepstrum(frame, size, window)
    // Reference statistics from nearby quefrencies, excluding the two echo lags.
    let mean = 0
    let sq = 0
    let n = 0
    for (let q = 20; q <= 160; q++) {
      if (Math.abs(q - d0) <= 2 || Math.abs(q - d1) <= 2) continue
      mean += c[q]
      sq += c[q] * c[q]
      n++
    }
    mean /= n
    const std = Math.sqrt(Math.max(1e-12, sq / n - mean * mean))
    zSum += (Math.max(c[d0], c[d1]) - mean) / std
    voiced++
    soft[s % payloadBits] += c[d1] - c[d0]
    seen[s % payloadBits]++
  }
  if (voiced < 4) return none
  const meanPeakZ = zSum / voiced
  const detected = meanPeakZ >= minPeakZ
  const complete = seen.every((count) => count > 0)
  const bits = Array.from(soft, (v) => (v > 0 ? 1 : 0))
  return {
    detected,
    id: detected && complete ? toHex(bitsToBytes(bits)) : null,
    confidence: Math.min(1, Math.max(0, meanPeakZ / (minPeakZ * 2))),
    segments,
    meanPeakZ,
  }
}
