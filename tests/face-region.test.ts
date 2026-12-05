import { describe, expect, it } from 'vitest'
import { IMAGE_SHIELD } from '@/lib/config'
import { createPixels } from '@/lib/media/pixels'
import { boxFromLandmarks, cropPixels, faceCropEmbedder, faceFocusWeight } from '@/lib/shield/face-region'

describe('face region', () => {
  it('pads the landmark box and clamps it to the frame', () => {
    const box = boxFromLandmarks([{ x: 0.4, y: 0.3 }, { x: 0.6, y: 0.7 }], 0.5)!
    expect(box.x).toBeCloseTo(0.3)
    expect(box.y).toBeCloseTo(0.1)
    expect(box.width).toBeCloseTo(0.4)
    expect(box.height).toBeCloseTo(0.8)
    const edge = boxFromLandmarks([{ x: 0, y: 0 }, { x: 0.2, y: 0.2 }], 1)!
    expect(edge.x).toBe(0)
    expect(edge.y).toBe(0)
  })

  it('returns null without landmarks', () => {
    expect(boxFromLandmarks([])).toBeNull()
  })

  it('crops exactly the boxed pixels', () => {
    const image = createPixels(10, 10)
    for (let i = 0; i < 100; i++) image.data[i * 4] = i
    const crop = cropPixels(image, { x: 0.2, y: 0.3, width: 0.3, height: 0.2 })
    expect([crop.width, crop.height]).toEqual([3, 2])
    expect(crop.data[0]).toBe(32)
    expect(crop.data[(1 * 3 + 2) * 4]).toBe(44)
  })

  it('weights the face fully and the background by backgroundGain', () => {
    const box = { x: 0.4, y: 0.4, width: 0.2, height: 0.2 }
    expect(faceFocusWeight(box, 0.5, 0.5)).toBe(1)
    expect(faceFocusWeight(box, 0.0, 0.0)).toBeCloseTo(IMAGE_SHIELD.backgroundGain)
    const near = faceFocusWeight(box, 0.62, 0.5)
    expect(near).toBeLessThan(1)
    expect(near).toBeGreaterThan(IMAGE_SHIELD.backgroundGain)
  })

  it('feeds the embedder only the resized face crop', async () => {
    const seen: [number, number][] = []
    const embedder = faceCropEmbedder(
      { embed: async (image) => (seen.push([image.width, image.height]), new Float32Array([1])) },
      { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    )
    await embedder.embed(createPixels(64, 48))
    expect(seen).toEqual([[IMAGE_SHIELD.faceCropSide, IMAGE_SHIELD.faceCropSide]])
  })
})
