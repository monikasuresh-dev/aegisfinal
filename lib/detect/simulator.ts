import { clonePixels, resizeBilinear, type PixelBuffer } from '@/lib/media/pixels'
import { boundingBox, LANDMARKS } from './landmarks'
import type { Point } from './types'

/**
 * Attack simulators for demos and self-tests. They reproduce the artefacts of a
 * cheap real-time face swap and a band-limited voice clone, so the detector can
 * be exercised without access to real deepfake tooling.
 */

const BLUR_RADIUS = 3
/** Tint applied to the pasted face (a different person's skin tone). */
const TINT = [22, -4, -24] as const
/** Mask starts below the eyebrows (fraction of face-box height). */
const MASK_TOP = 0.3
const MASK_FULL = 0.42

interface FrozenFace {
  patch: PixelBuffer
  /** Landmarks normalised to the captured face box. */
  relative: Point[]
}

function boxBlur(image: PixelBuffer, radius: number): PixelBuffer {
  const { width, height } = image
  const pass = (src: PixelBuffer, horizontal: boolean) => {
    const out = clonePixels(src)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const sum = [0, 0, 0]
        let n = 0
        for (let k = -radius; k <= radius; k++) {
          const sx = horizontal ? Math.min(width - 1, Math.max(0, x + k)) : x
          const sy = horizontal ? y : Math.min(height - 1, Math.max(0, y + k))
          const p = (sy * width + sx) * 4
          sum[0] += src.data[p]
          sum[1] += src.data[p + 1]
          sum[2] += src.data[p + 2]
          n++
        }
        const o = (y * width + x) * 4
        out.data[o] = sum[0] / n
        out.data[o + 1] = sum[1] / n
        out.data[o + 2] = sum[2] / n
      }
    }
    return out
  }
  return pass(pass(image, true), false)
}

function cropPixels(image: PixelBuffer, x0: number, y0: number, width: number, height: number): PixelBuffer {
  const out: PixelBuffer = { width, height, data: new Uint8ClampedArray(width * height * 4) }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(image.width - 1, Math.max(0, x0 + x))
      const sy = Math.min(image.height - 1, Math.max(0, y0 + y))
      const s = (sy * image.width + sx) * 4
      const o = (y * width + x) * 4
      out.data[o] = image.data[s] + TINT[0]
      out.data[o + 1] = image.data[s + 1] + TINT[1]
      out.data[o + 2] = image.data[s + 2] + TINT[2]
      out.data[o + 3] = 255
    }
  }
  return out
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Simulated face swap: on the first frame it captures the lower face, then on
 * every frame pastes that frozen, smoothed, re-tinted copy back over the live
 * face with a feathered mask. The returned landmarks follow the frozen face,
 * exactly as a swap model's output would: no blinking, no lip movement.
 */
export class FaceSwapSimulator {
  private frozen: FrozenFace | null = null

  reset() {
    this.frozen = null
  }

  apply(image: PixelBuffer, landmarks: readonly Point[]): { image: PixelBuffer; landmarks: Point[] } {
    const pixels = landmarks.map((p) => ({ x: p.x * image.width, y: p.y * image.height }))
    const box = boundingBox(LANDMARKS.faceOval.map((i) => pixels[i]))
    const bw = Math.max(8, Math.round(box.width))
    const bh = Math.max(8, Math.round(box.height))
    const bx = Math.round(box.x)
    const by = Math.round(box.y)

    if (!this.frozen) {
      this.frozen = {
        patch: boxBlur(cropPixels(image, bx, by, bw, bh), BLUR_RADIUS),
        relative: pixels.map((p) => ({ x: (p.x - box.x) / box.width, y: (p.y - box.y) / box.height })),
      }
    }
    const patch = resizeBilinear(this.frozen.patch, bw, bh)
    const out = clonePixels(image)
    for (let y = 0; y < bh; y++) {
      const v = (y + 0.5) / bh
      const vertical = smoothstep(MASK_TOP, MASK_FULL, v)
      if (vertical === 0) continue
      for (let x = 0; x < bw; x++) {
        const tx = bx + x
        const ty = by + y
        if (tx < 0 || ty < 0 || tx >= image.width || ty >= image.height) continue
        const u = (x + 0.5) / bw
        const r = Math.hypot((u - 0.5) / 0.5, (v - 0.5) / 0.5)
        const weight = vertical * (1 - smoothstep(0.9, 1, r))
        if (weight === 0) continue
        const s = (y * bw + x) * 4
        const o = (ty * image.width + tx) * 4
        for (let c = 0; c < 3; c++) out.data[o + c] = out.data[o + c] * (1 - weight) + patch.data[s + c] * weight
      }
    }
    const frozenLandmarks = this.frozen.relative.map((p) => ({
      x: (box.x + p.x * box.width) / image.width,
      y: (box.y + p.y * box.height) / image.height,
    }))
    return { image: out, landmarks: frozenLandmarks }
  }
}

/**
 * Text-to-speech-like voice: perfectly regular pitch (no jitter), flat syllable
 * plateaus (no shimmer) and nothing above ~7 kHz, like many cloning vocoders.
 */
export function synthesizeClonedVoice(seconds: number, sampleRate: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * sampleRate))
  const syllable = 0.25
  const attack = 0.04
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate
    const f0 = 118 + 8 * Math.sin(2 * Math.PI * 0.3 * t)
    phase += (2 * Math.PI * f0) / sampleRate
    const harmonics = Math.floor(7_000 / f0)
    let s = 0
    for (let h = 1; h <= harmonics; h++) s += Math.sin(h * phase) / h
    const pos = t % syllable
    const envelope = pos > syllable - 0.02 ? 0 : Math.min(1, pos / attack, (syllable - 0.02 - pos) / attack)
    out[i] = 0.18 * envelope * s
  }
  return out
}
