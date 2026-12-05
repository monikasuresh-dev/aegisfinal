import { luma, type PixelBuffer } from '@/lib/media/pixels'
import { skinDeltaE } from './color'
import { distance, eyeAspectRatio, LANDMARKS, MIN_LANDMARKS } from './landmarks'
import type { Point, Rgb, VideoFeatures } from './types'

/** Spoke positions (fraction of centroid→outline distance) for boundary texture sampling. */
const INNER_RING = [0.72, 0.78, 0.84, 0.9] as const
const OUTER_RING = [1.1, 1.16, 1.22, 1.28] as const
const MIN_TEXTURE = 0.5

export function emptyVideoFeatures(t: number): VideoFeatures {
  return {
    t,
    faceFound: false,
    skinRgb: null,
    eyeAspect: null,
    mouthOpen: null,
    boundaryUpper: null,
    boundaryLower: null,
    skinDeltaE: null,
  }
}

/** Mean RGB of a square patch centred on `centre` (pixel coords). Null if mostly off-frame. */
export function patchMean(image: PixelBuffer, centre: Point, radius: number): Rgb | null {
  const r = Math.max(1, Math.round(radius))
  let red = 0
  let green = 0
  let blue = 0
  let count = 0
  for (let y = Math.round(centre.y) - r; y <= Math.round(centre.y) + r; y++) {
    if (y < 0 || y >= image.height) continue
    for (let x = Math.round(centre.x) - r; x <= Math.round(centre.x) + r; x++) {
      if (x < 0 || x >= image.width) continue
      const p = (y * image.width + x) * 4
      red += image.data[p]
      green += image.data[p + 1]
      blue += image.data[p + 2]
      count++
    }
  }
  const expected = (2 * r + 1) ** 2
  return count >= expected * 0.5 ? [red / count, green / count, blue / count] : null
}

function lumaAt(image: PixelBuffer, x: number, y: number): number {
  const cx = Math.min(image.width - 1, Math.max(0, Math.round(x)))
  const cy = Math.min(image.height - 1, Math.max(0, Math.round(y)))
  const p = (cy * image.width + cx) * 4
  return luma(image.data[p], image.data[p + 1], image.data[p + 2])
}

/** Absolute Laplacian of luminance: a cheap measure of local fine texture. */
function textureAt(image: PixelBuffer, x: number, y: number): number {
  const centre = lumaAt(image, x, y)
  return Math.abs(4 * centre - lumaAt(image, x - 1, y) - lumaAt(image, x + 1, y) - lumaAt(image, x, y - 1) - lumaAt(image, x, y + 1))
}

/**
 * Ratio of fine texture just inside the face outline to just outside it, for the
 * upper and lower half of the outline. Face swaps are blended into the target
 * frame and usually leave the inside smoother (or sharper) than its surroundings.
 */
export function boundaryTextureRatios(image: PixelBuffer, pixels: readonly Point[]): { upper: number | null; lower: number | null } {
  const outline = LANDMARKS.faceOval.map((i) => pixels[i])
  const centroid = outline.reduce((acc, p) => ({ x: acc.x + p.x / outline.length, y: acc.y + p.y / outline.length }), { x: 0, y: 0 })
  const sums = { upper: { inner: 0, outer: 0 }, lower: { inner: 0, outer: 0 } }
  for (const point of outline) {
    const half = point.y < centroid.y ? sums.upper : sums.lower
    const dx = point.x - centroid.x
    const dy = point.y - centroid.y
    for (const s of INNER_RING) half.inner += textureAt(image, centroid.x + dx * s, centroid.y + dy * s)
    for (const s of OUTER_RING) half.outer += textureAt(image, centroid.x + dx * s, centroid.y + dy * s)
  }
  const ratio = ({ inner, outer }: { inner: number; outer: number }) =>
    outer > MIN_TEXTURE * OUTER_RING.length && inner > 0 ? inner / outer : null
  return { upper: ratio(sums.upper), lower: ratio(sums.lower) }
}

function averageRgb(colours: (Rgb | null)[]): Rgb | null {
  const valid = colours.filter((c): c is Rgb => c !== null)
  if (valid.length === 0) return null
  const sum = valid.reduce((acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]] as const, [0, 0, 0] as Rgb)
  return [sum[0] / valid.length, sum[1] / valid.length, sum[2] / valid.length]
}

/**
 * Extracts every per-frame measurement from one analysed face.
 * `landmarks` are normalised (0–1) coordinates in `image`.
 */
export function extractVideoFeatures(image: PixelBuffer, landmarks: readonly Point[] | null, t: number): VideoFeatures {
  if (!landmarks || landmarks.length < MIN_LANDMARKS) return emptyVideoFeatures(t)
  const pixels = landmarks.map((p) => ({ x: p.x * image.width, y: p.y * image.height }))
  const faceWidth = distance(pixels[LANDMARKS.faceLeft], pixels[LANDMARKS.faceRight])
  if (faceWidth < 24) return emptyVideoFeatures(t)

  const patch = faceWidth * 0.06
  const forehead = patchMean(image, pixels[LANDMARKS.forehead], patch)
  const leftCheek = patchMean(image, pixels[LANDMARKS.leftCheek], patch)
  const rightCheek = patchMean(image, pixels[LANDMARKS.rightCheek], patch)
  const cheeks = averageRgb([leftCheek, rightCheek])
  const mouthWidth = distance(pixels[LANDMARKS.mouthLeft], pixels[LANDMARKS.mouthRight])
  const boundary = boundaryTextureRatios(image, pixels)

  return {
    t,
    faceFound: true,
    skinRgb: averageRgb([forehead, leftCheek, rightCheek]),
    eyeAspect: (eyeAspectRatio(pixels, LANDMARKS.eyeA) + eyeAspectRatio(pixels, LANDMARKS.eyeB)) / 2,
    mouthOpen: mouthWidth > 0 ? distance(pixels[LANDMARKS.upperLipInner], pixels[LANDMARKS.lowerLipInner]) / mouthWidth : null,
    boundaryUpper: boundary.upper,
    boundaryLower: boundary.lower,
    skinDeltaE: forehead && cheeks ? skinDeltaE(forehead, cheeks) : null,
  }
}
