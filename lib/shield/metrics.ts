import { luma, type PixelBuffer } from '@/lib/media/pixels'

/** Peak signal-to-noise ratio over RGB, in dB. Infinity for identical images. */
export function psnr(a: PixelBuffer, b: PixelBuffer): number {
  if (a.width !== b.width || a.height !== b.height) throw new Error('Image sizes differ')
  let sum = 0
  let count = 0
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = a.data[i + c] - b.data[i + c]
      sum += d * d
    }
    count += 3
  }
  const mse = sum / count
  return mse === 0 ? Number.POSITIVE_INFINITY : 10 * Math.log10((255 * 255) / mse)
}

/** Mean SSIM on luminance over non-overlapping 8x8 windows. */
export function ssim(a: PixelBuffer, b: PixelBuffer): number {
  if (a.width !== b.width || a.height !== b.height) throw new Error('Image sizes differ')
  const c1 = (0.01 * 255) ** 2
  const c2 = (0.03 * 255) ** 2
  let total = 0
  let windows = 0
  for (let by = 0; by + 8 <= a.height; by += 8) {
    for (let bx = 0; bx + 8 <= a.width; bx += 8) {
      let ma = 0
      let mb = 0
      let va = 0
      let vb = 0
      let cov = 0
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const p = ((by + y) * a.width + bx + x) * 4
          const ya = luma(a.data[p], a.data[p + 1], a.data[p + 2])
          const yb = luma(b.data[p], b.data[p + 1], b.data[p + 2])
          ma += ya
          mb += yb
          va += ya * ya
          vb += yb * yb
          cov += ya * yb
        }
      }
      ma /= 64
      mb /= 64
      va = va / 64 - ma * ma
      vb = vb / 64 - mb * mb
      cov = cov / 64 - ma * mb
      total += ((2 * ma * mb + c1) * (2 * cov + c2)) / ((ma * ma + mb * mb + c1) * (va + vb + c2))
      windows++
    }
  }
  return windows ? total / windows : 1
}

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length === 0) throw new Error('Vectors must be non-empty and equal length')
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

/** Signal-to-noise ratio of `processed` relative to `original`, in dB. */
export function snrDb(original: Float32Array, processed: Float32Array): number {
  let signal = 0
  let noise = 0
  const n = Math.min(original.length, processed.length)
  for (let i = 0; i < n; i++) {
    signal += original[i] * original[i]
    const d = processed[i] - original[i]
    noise += d * d
  }
  return noise === 0 ? Number.POSITIVE_INFINITY : 10 * Math.log10(signal / noise)
}

/** Largest per-channel absolute difference (L∞), in 0–255 units. */
export function maxAbsDiff(a: PixelBuffer, b: PixelBuffer): number {
  let max = 0
  for (let i = 0; i < a.data.length; i++) {
    if ((i & 3) === 3) continue
    max = Math.max(max, Math.abs(a.data[i] - b.data[i]))
  }
  return max
}
