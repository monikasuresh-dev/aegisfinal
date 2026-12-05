import type { PixelBuffer } from '@/lib/crypto/hash'

export type { PixelBuffer }

export function createPixels(width: number, height: number): PixelBuffer {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) }
}

export function clonePixels(image: PixelBuffer): PixelBuffer {
  return { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) }
}

/** Composites transparency onto white and forces alpha=255, so hashes are stable across decoders. */
export function flattenAlpha(image: PixelBuffer): PixelBuffer {
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255
    if (a < 1) {
      data[i] = Math.round(data[i] * a + 255 * (1 - a))
      data[i + 1] = Math.round(data[i + 1] * a + 255 * (1 - a))
      data[i + 2] = Math.round(data[i + 2] * a + 255 * (1 - a))
      data[i + 3] = 255
    }
  }
  return image
}

export function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/** Bilinear resample (pixel-centre aligned). */
export function resizeBilinear(image: PixelBuffer, width: number, height: number): PixelBuffer {
  const out = createPixels(width, height)
  const sx = image.width / width
  const sy = image.height / height
  const src = image.data
  for (let y = 0; y < height; y++) {
    const fy = Math.min(Math.max((y + 0.5) * sy - 0.5, 0), image.height - 1)
    const y0 = Math.floor(fy)
    const y1 = Math.min(y0 + 1, image.height - 1)
    const wy = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = Math.min(Math.max((x + 0.5) * sx - 0.5, 0), image.width - 1)
      const x0 = Math.floor(fx)
      const x1 = Math.min(x0 + 1, image.width - 1)
      const wx = fx - x0
      const o = (y * width + x) * 4
      for (let c = 0; c < 4; c++) {
        const a = src[(y0 * image.width + x0) * 4 + c]
        const b = src[(y0 * image.width + x1) * 4 + c]
        const d = src[(y1 * image.width + x0) * 4 + c]
        const e = src[(y1 * image.width + x1) * 4 + c]
        out.data[o + c] = (a * (1 - wx) + b * wx) * (1 - wy) + (d * (1 - wx) + e * wx) * wy
      }
    }
  }
  return out
}

/** Dimensions that fit inside `maxSide` while preserving aspect ratio. */
export function fitWithin(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Bilinear sample of a scalar grid (gw x gh) at normalised coordinates u,v in [0,1]. */
export function sampleGrid(grid: Float32Array, gw: number, gh: number, u: number, v: number, stride = 1, offset = 0) {
  const fx = Math.min(Math.max(u * gw - 0.5, 0), gw - 1)
  const fy = Math.min(Math.max(v * gh - 0.5, 0), gh - 1)
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const x1 = Math.min(x0 + 1, gw - 1)
  const y1 = Math.min(y0 + 1, gh - 1)
  const wx = fx - x0
  const wy = fy - y0
  const at = (x: number, y: number) => grid[(y * gw + x) * stride + offset]
  return (at(x0, y0) * (1 - wx) + at(x1, y0) * wx) * (1 - wy) + (at(x0, y1) * (1 - wx) + at(x1, y1) * wx) * wy
}
