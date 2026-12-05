import { IMAGE_SHIELD } from '@/lib/config'
import { idct8x8, ZIGZAG } from '@/lib/dsp/dct'
import { gaussian } from '@/lib/dsp/prng'
import { clonePixels, fitWithin, luma, resizeBilinear, sampleGrid, type PixelBuffer } from '@/lib/media/pixels'
import { faceCropEmbedder, faceFocusWeight, type FaceBox } from './face-region'
import { cosineSimilarity, psnr } from './metrics'

/** Anything that maps an image to a feature vector (MediaPipe in the app, a fake in tests). */
export interface Embedder {
  embed(image: PixelBuffer): Promise<Float32Array>
}

export interface CloakProgress {
  iteration: number
  total: number
  cosine: number | null
}

export interface CloakOptions {
  /** L∞ budget in 0–255 units. */
  epsilon: number
  iterations?: number
  embedder?: Embedder | null
  /** Detected face: the perturbation concentrates there and steering targets the face crop. */
  face?: FaceBox | null
  random?: () => number
  onProgress?: (progress: CloakProgress) => void
  signal?: AbortSignal
}

export interface CloakResult {
  image: PixelBuffer
  /** Embedding cosine of the working copy after optimisation (null without an embedder). */
  cosine: number | null
  iterationsRun: number
}

/**
 * Just-noticeable-difference mask in [0.3, 1]: high in textured or very dark /
 * bright regions where the eye hides changes, low in flat areas like skies.
 */
export function jndMask(image: PixelBuffer): Float32Array {
  const gw = Math.ceil(image.width / 8)
  const gh = Math.ceil(image.height / 8)
  const grid = new Float32Array(gw * gh)
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let sum = 0
      let sq = 0
      let n = 0
      for (let y = gy * 8; y < Math.min(image.height, gy * 8 + 8); y++) {
        for (let x = gx * 8; x < Math.min(image.width, gx * 8 + 8); x++) {
          const p = (y * image.width + x) * 4
          const v = luma(image.data[p], image.data[p + 1], image.data[p + 2])
          sum += v
          sq += v * v
          n++
        }
      }
      const mean = sum / n
      const std = Math.sqrt(Math.max(0, sq / n - mean * mean))
      const luminanceAdaptation = 1 + (0.5 * Math.abs(mean - 128)) / 128
      grid[gy * gw + gx] = Math.min(1, Math.max(0.3, (std / 12) * luminanceAdaptation))
    }
  }
  // Bilinear upsampling avoids visible block edges in the perturbation amplitude.
  const mask = new Float32Array(image.width * image.height)
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      mask[y * image.width + x] = sampleGrid(grid, gw, gh, (x + 0.5) / image.width, (y + 0.5) / image.height)
    }
  }
  return mask
}

/** Band-limited (mid-frequency DCT) luminance noise, normalised to [-1, 1]. */
export function bandNoise(width: number, height: number, random: () => number): Float32Array {
  const noise = new Float32Array(width * height)
  const [lo, hi] = IMAGE_SHIELD.noiseBand
  const coef = new Float64Array(64)
  let peak = 1e-9
  for (let by = 0; by < Math.ceil(height / 8); by++) {
    for (let bx = 0; bx < Math.ceil(width / 8); bx++) {
      coef.fill(0)
      for (let i = lo; i <= hi; i++) coef[ZIGZAG[i]] = gaussian(random)
      idct8x8(coef)
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const px = bx * 8 + x
          const py = by * 8 + y
          if (px >= width || py >= height) continue
          const v = coef[y * 8 + x]
          noise[py * width + px] = v
          peak = Math.max(peak, Math.abs(v))
        }
      }
    }
  }
  // Soft-normalise by a high percentile proxy so a few outliers don't shrink everything.
  const scale = 1 / (peak * 0.5)
  for (let i = 0; i < noise.length; i++) noise[i] = Math.max(-1, Math.min(1, noise[i] * scale))
  return noise
}

interface Layers {
  base: PixelBuffer
  mask: Float32Array
  noise: Float32Array
}

const GRID = IMAGE_SHIELD.spsaGrid

const clampUnit = (value: number) => Math.max(-1, Math.min(1, value))

function buildLayers(base: PixelBuffer, random: () => number, focus: FaceBox | null = null): Layers {
  const mask = jndMask(base)
  if (focus) {
    for (let y = 0; y < base.height; y++) {
      const v = (y + 0.5) / base.height
      for (let x = 0; x < base.width; x++) mask[y * base.width + x] *= faceFocusWeight(focus, (x + 0.5) / base.width, v)
    }
  }
  return { base, mask, noise: bandNoise(base.width, base.height, random) }
}

/** p(x, c) = ε · mask(x) · clamp(0.5·noise(x) + θ(x, c), −1, 1), added to every RGB channel. */
function compose({ base, mask, noise }: Layers, theta: Float32Array, epsilon: number, gain = 1): PixelBuffer {
  const out = clonePixels(base)
  const { width, height } = base
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const i = y * width + x
      const amplitude = epsilon * mask[i] * gain
      for (let c = 0; c < 3; c++) {
        const steer = sampleGrid(theta, GRID, GRID, u, v, 3, c)
        out.data[i * 4 + c] = base.data[i * 4 + c] + amplitude * clampUnit(0.5 * noise[i] + steer)
      }
    }
  }
  return out
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Cloaking was cancelled', 'AbortError')
}

interface SteeringOptions {
  image: PixelBuffer
  embedder: Embedder
  face: FaceBox | null
  epsilon: number
  iterations: number
  random: () => number
  onProgress?: (progress: CloakProgress) => void
  signal?: AbortSignal
}

interface Steering {
  theta: Float32Array
  cosine: number
  iterationsRun: number
}

/** Random ±1 perturbation direction and the two probes θ ± c·Δ, kept inside [-1, 1]. */
function spsaProbes(theta: Float32Array, random: () => number) {
  const c = IMAGE_SHIELD.spsaStep
  const delta = new Float32Array(theta.length)
  const plus = new Float32Array(theta.length)
  const minus = new Float32Array(theta.length)
  for (let i = 0; i < theta.length; i++) {
    delta[i] = random() < 0.5 ? -1 : 1
    plus[i] = clampUnit(theta[i] + c * delta[i])
    minus[i] = clampUnit(theta[i] - c * delta[i])
  }
  return { delta, plus, minus }
}

/** Signed SPSA step toward lower similarity, projected back into [-1, 1]. */
function spsaStep(theta: Float32Array, delta: Float32Array, direction: number): Float32Array {
  const next = new Float32Array(theta.length)
  for (let i = 0; i < theta.length; i++) next[i] = clampUnit(theta[i] - IMAGE_SHIELD.spsaLearningRate * direction * delta[i])
  return next
}

/**
 * Black-box SPSA search on a downscaled working copy for the coarse steering
 * grid θ that pushes the image's embedding furthest from the original.
 */
async function optimiseSteering({ image, embedder: base, face, epsilon, iterations, random, onProgress, signal }: SteeringOptions): Promise<Steering> {
  const embedder = face ? faceCropEmbedder(base, face) : base
  // A face crop needs more working resolution to keep its identity detail.
  const side = face ? Math.round(IMAGE_SHIELD.workingSide / Math.sqrt(Math.max(face.width * face.height, 0.25))) : IMAGE_SHIELD.workingSide
  const size = fitWithin(image.width, image.height, side)
  const work = buildLayers(resizeBilinear(image, size.width, size.height), random, face)
  const reference = await embedder.embed(work.base)
  const score = async (theta: Float32Array) => cosineSimilarity(reference, await embedder.embed(compose(work, theta, epsilon)))

  let theta: Float32Array = new Float32Array(GRID * GRID * 3)
  let best = await score(theta)
  let iterationsRun = 0
  onProgress?.({ iteration: 0, total: iterations, cosine: best })

  for (let t = 1; t <= iterations; t++) {
    throwIfAborted(signal)
    const { delta, plus, minus } = spsaProbes(theta, random)
    const fPlus = await score(plus)
    const fMinus = await score(minus)
    const next = spsaStep(theta, delta, Math.sign(fPlus - fMinus) || 1)
    // Greedy acceptance of the best probe seen makes a 12-step budget count.
    const candidates: [number, Float32Array][] = [
      [fPlus, plus],
      [fMinus, minus],
      [await score(next), next],
    ]
    for (const [value, candidate] of candidates) {
      if (value < best) {
        best = value
        theta = candidate
      }
    }
    iterationsRun = t
    onProgress?.({ iteration: t, total: iterations, cosine: best })
    if (best <= IMAGE_SHIELD.targetCosine) break
  }
  return { theta, cosine: best, iterationsRun }
}

/** Guarantees imperceptibility: shrinks the perturbation until PSNR is back above the floor. */
function composeWithinQuality(original: PixelBuffer, layers: Layers, theta: Float32Array, epsilon: number): PixelBuffer {
  let output = compose(layers, theta, epsilon)
  for (let gain = 0.85; psnr(original, output) < IMAGE_SHIELD.minPsnr && gain > 0.2; gain -= 0.15) {
    output = compose(layers, theta, epsilon, gain)
  }
  return output
}

/**
 * Adds a perceptually masked perturbation, then (if an embedder is available)
 * steers it with SPSA so the image's AI embedding drifts away from the original.
 * The perturbation stays within the ε budget at every step.
 */
export async function cloakImage(image: PixelBuffer, options: CloakOptions): Promise<CloakResult> {
  const { epsilon, embedder, onProgress, signal } = options
  const face = options.face ?? null
  const random = options.random ?? Math.random
  const iterations = embedder ? (options.iterations ?? IMAGE_SHIELD.iterations) : 0
  const full = buildLayers(image, random, face)

  const steering: Steering | null =
    embedder && iterations > 0
      ? await optimiseSteering({ image, embedder, face, epsilon, iterations, random, onProgress, signal })
      : null

  throwIfAborted(signal)
  const theta = steering?.theta ?? new Float32Array(GRID * GRID * 3)
  return {
    image: composeWithinQuality(image, full, theta, epsilon),
    cosine: steering?.cosine ?? null,
    iterationsRun: steering?.iterationsRun ?? 0,
  }
}

/** Visualises the perturbation amplified around mid-grey (for the "show ×20" view). */
export function amplifiedDifference(original: PixelBuffer, cloaked: PixelBuffer, factor = 20): PixelBuffer {
  const out = clonePixels(original)
  for (let i = 0; i < out.data.length; i += 4) {
    for (let c = 0; c < 3; c++) out.data[i + c] = 128 + (cloaked.data[i + c] - original.data[i + c]) * factor
    out.data[i + 3] = 255
  }
  return out
}
