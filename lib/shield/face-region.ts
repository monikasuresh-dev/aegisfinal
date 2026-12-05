import { IMAGE_SHIELD } from '@/lib/config'
import { createPixels, resizeBilinear, type PixelBuffer } from '@/lib/media/pixels'
import type { Embedder } from './image-cloak'

/** Face bounding box in normalised [0, 1] image coordinates, so it applies at any resolution. */
export interface FaceBox {
  x: number
  y: number
  width: number
  height: number
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))

/**
 * Box around face landmarks, padded so hair line, jaw and ears — the parts a
 * face-swapper aligns and blends — are covered too. Returns null for no points.
 */
export function boxFromLandmarks(points: readonly { x: number; y: number }[], margin: number = IMAGE_SHIELD.faceMargin): FaceBox | null {
  if (points.length === 0) return null
  let minX = 1
  let minY = 1
  let maxX = 0
  let maxY = 0
  for (const { x, y } of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const padX = (maxX - minX) * margin
  const padY = (maxY - minY) * margin
  const x = clamp01(minX - padX)
  const y = clamp01(minY - padY)
  const width = clamp01(maxX + padX) - x
  const height = clamp01(maxY + padY) - y
  return width > 0 && height > 0 ? { x, y, width, height } : null
}

/** Pixel rectangle of a normalised box, at least one pixel in each direction. */
export function boxToPixels(box: FaceBox, width: number, height: number) {
  const left = Math.min(width - 1, Math.floor(box.x * width))
  const top = Math.min(height - 1, Math.floor(box.y * height))
  return {
    left,
    top,
    width: Math.max(1, Math.min(width - left, Math.round(box.width * width))),
    height: Math.max(1, Math.min(height - top, Math.round(box.height * height))),
  }
}

export function cropPixels(image: PixelBuffer, box: FaceBox): PixelBuffer {
  const rect = boxToPixels(box, image.width, image.height)
  const out = createPixels(rect.width, rect.height)
  for (let y = 0; y < rect.height; y++) {
    const from = ((rect.top + y) * image.width + rect.left) * 4
    out.data.set(image.data.subarray(from, from + rect.width * 4), y * rect.width * 4)
  }
  return out
}

/**
 * Wraps an embedder so it only ever sees the face crop. Steering against it
 * attacks the identity features a face-swapper extracts, not the background.
 */
export function faceCropEmbedder(embedder: Embedder, box: FaceBox): Embedder {
  return {
    embed(image) {
      const crop = cropPixels(image, box)
      const side = IMAGE_SHIELD.faceCropSide
      return embedder.embed(resizeBilinear(crop, side, side))
    },
  }
}

/**
 * Perturbation weight at (u, v): 1 on the face, `backgroundGain` far from it,
 * with a smooth ramp so there is no visible edge around the face.
 */
export function faceFocusWeight(box: FaceBox, u: number, v: number): number {
  const dx = Math.max(box.x - u, 0, u - (box.x + box.width)) / Math.max(box.width, 1e-6)
  const dy = Math.max(box.y - v, 0, v - (box.y + box.height)) / Math.max(box.height, 1e-6)
  const distance = Math.hypot(dx, dy)
  const ramp = Math.min(1, distance / IMAGE_SHIELD.faceFeather)
  const smooth = ramp * ramp * (3 - 2 * ramp)
  return 1 - (1 - IMAGE_SHIELD.backgroundGain) * smooth
}
