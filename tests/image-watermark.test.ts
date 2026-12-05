import { describe, expect, it } from 'vitest'
import { resizeBilinear } from '@/lib/media/pixels'
import { detectImageWatermark, embedImageWatermark } from '@/lib/shield/image-watermark'
import { psnr } from '@/lib/shield/metrics'
import { addNoise, simulateJpeg, syntheticImage } from './fixtures'

const PAYLOAD = 'a3f09c41d27e5b88'

describe('image watermark', () => {
  const original = syntheticImage(256, 256)
  const marked = embedImageWatermark(original, PAYLOAD)

  it('is imperceptible (PSNR > 40 dB)', () => {
    expect(psnr(original, marked)).toBeGreaterThan(40)
  })

  it('recovers the exact payload', () => {
    const reading = detectImageWatermark(marked)
    expect(reading.detected).toBe(true)
    expect(reading.id).toBe(PAYLOAD)
  })

  it('does not fire on unmarked images', () => {
    for (const seed of [1, 2, 3, 4]) {
      expect(detectImageWatermark(syntheticImage(256, 256, seed)).detected).toBe(false)
    }
  })

  it('survives JPEG quality 75', () => {
    const reading = detectImageWatermark(simulateJpeg(marked, 75))
    expect(reading.detected).toBe(true)
    expect(reading.id).toBe(PAYLOAD)
  })

  it('survives additive noise', () => {
    expect(detectImageWatermark(addNoise(marked, 6)).id).toBe(PAYLOAD)
  })

  it('survives a 0.75x down/up resample', () => {
    const resampled = resizeBilinear(resizeBilinear(marked, 192, 192), 256, 256)
    expect(detectImageWatermark(resampled).id).toBe(PAYLOAD)
  })

  it('refuses images that are too small', () => {
    expect(detectImageWatermark(syntheticImage(32, 32)).detected).toBe(false)
  })
})
