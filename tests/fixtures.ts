import { dct8x8, idct8x8 } from '@/lib/dsp/dct'
import { mulberry32 } from '@/lib/dsp/prng'
import { clonePixels, createPixels, luma, type PixelBuffer } from '@/lib/media/pixels'

/** Deterministic natural-ish test image: gradients, structured texture and sensor noise. */
export function syntheticImage(width = 256, height = 256, seed = 7): PixelBuffer {
  const random = mulberry32(seed)
  const image = createPixels(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4
      const texture = 28 * Math.sin(x / 5.3) * Math.cos(y / 7.1) + 18 * Math.sin((x + y) / 13)
      const noise = (random() - 0.5) * 16
      image.data[p] = 90 + (x / width) * 90 + texture + noise
      image.data[p + 1] = 70 + (y / height) * 100 + texture * 0.8 + noise
      image.data[p + 2] = 110 + texture * 0.6 + noise
      image.data[p + 3] = 255
    }
  }
  return image
}

const JPEG_LUMA = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87,
  80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92,
  95, 98, 112, 100, 103, 99,
]

/** Simulates JPEG's lossy step: quantises luminance DCT coefficients with the standard table at `quality`. */
export function simulateJpeg(image: PixelBuffer, quality: number): PixelBuffer {
  const scale = quality < 50 ? 5000 / quality : 200 - quality * 2
  const table = JPEG_LUMA.map((q) => Math.max(1, Math.floor((q * scale + 50) / 100)))
  const out = clonePixels(image)
  const block = new Float64Array(64)
  const original = new Float64Array(64)
  for (let by = 0; by + 8 <= image.height; by += 8) {
    for (let bx = 0; bx + 8 <= image.width; bx += 8) {
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const p = ((by + y) * image.width + bx + x) * 4
          block[y * 8 + x] = luma(image.data[p], image.data[p + 1], image.data[p + 2]) - 128
        }
      }
      original.set(block)
      dct8x8(block)
      for (let i = 0; i < 64; i++) block[i] = Math.round(block[i] / table[i]) * table[i]
      idct8x8(block)
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const p = ((by + y) * image.width + bx + x) * 4
          const d = block[y * 8 + x] - original[y * 8 + x]
          out.data[p] = image.data[p] + d
          out.data[p + 1] = image.data[p + 1] + d
          out.data[p + 2] = image.data[p + 2] + d
        }
      }
    }
  }
  return out
}

export function addNoise(image: PixelBuffer, amplitude: number, seed = 3): PixelBuffer {
  const random = mulberry32(seed)
  const out = clonePixels(image)
  for (let i = 0; i < out.data.length; i++) if ((i & 3) !== 3) out.data[i] = image.data[i] + (random() - 0.5) * 2 * amplitude
  return out
}

/** Speech-like test signal: vibrato harmonics, formant-ish rolloff, syllable envelope and breath noise. */
export function syntheticVoice(seconds = 9, sampleRate = 48_000, seed = 11): Float32Array {
  const random = mulberry32(seed)
  const out = new Float32Array(Math.round(seconds * sampleRate))
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate
    const f0 = 130 + 12 * Math.sin(2 * Math.PI * 5.2 * t) + 4 * (random() - 0.5)
    phase += (2 * Math.PI * f0) / sampleRate
    let s = 0
    for (let h = 1; h <= 30; h++) s += Math.sin(h * phase) / (h * (1 + ((h * f0) / 3000) ** 2))
    const envelope = 0.55 + 0.45 * Math.sin(2 * Math.PI * 3.1 * t) ** 2
    out[i] = 0.25 * envelope * s + 0.01 * (random() - 0.5)
  }
  return out
}
