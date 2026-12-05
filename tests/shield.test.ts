import { describe, expect, it } from 'vitest'
import { mulberry32 } from '@/lib/dsp/prng'
import { floatToPcm16, pcm16ToFloat } from '@/lib/media/wav'
import { AUDIO_SHIELD } from '@/lib/config'
import { cloakAudio, cloakVoice } from '@/lib/shield/audio-cloak'
import { speakerSimilarity } from '@/lib/shield/speaker-features'
import { detectAudioWatermark, embedAudioWatermark } from '@/lib/shield/audio-watermark'
import { cloakImage, jndMask, type Embedder } from '@/lib/shield/image-cloak'
import { maxAbsDiff, psnr, ssim } from '@/lib/shield/metrics'
import type { PixelBuffer } from '@/lib/media/pixels'
import { syntheticImage, syntheticVoice } from './fixtures'

/** Deterministic stand-in for MediaPipe: a fixed random projection of a downsampled image. */
function fakeEmbedder(dim = 64): Embedder {
  const random = mulberry32(99)
  const weights = Array.from({ length: dim }, () => Float32Array.from({ length: 16 * 16 * 3 }, () => random() - 0.5))
  return {
    async embed(image: PixelBuffer) {
      const features = new Float32Array(16 * 16 * 3)
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const p = (Math.floor(((y + 0.5) * image.height) / 16) * image.width + Math.floor(((x + 0.5) * image.width) / 16)) * 4
          for (let c = 0; c < 3; c++) features[(y * 16 + x) * 3 + c] = image.data[p + c] / 255 - 0.5
        }
      }
      return Float32Array.from(weights, (w) => w.reduce((sum, v, i) => sum + v * features[i], 0))
    },
  }
}

describe('image cloak', () => {
  const original = syntheticImage(192, 192)

  it('builds a mask in [0.3, 1]', () => {
    const mask = jndMask(original)
    expect(Math.min(...mask)).toBeGreaterThanOrEqual(0.3 - 1e-6)
    expect(Math.max(...mask)).toBeLessThanOrEqual(1 + 1e-6)
  })

  it('respects the L∞ budget and stays imperceptible without an embedder', async () => {
    const { image, cosine } = await cloakImage(original, { epsilon: 4, random: mulberry32(1) })
    expect(cosine).toBeNull()
    expect(maxAbsDiff(original, image)).toBeLessThanOrEqual(4.5)
    expect(psnr(original, image)).toBeGreaterThan(38)
    expect(ssim(original, image)).toBeGreaterThan(0.95)
  })

  it('pushes the embedding away while staying in budget', async () => {
    const progress: number[] = []
    const result = await cloakImage(original, {
      epsilon: 8,
      embedder: fakeEmbedder(),
      random: mulberry32(2),
      onProgress: (p) => progress.push(p.iteration),
    })
    expect(result.cosine).not.toBeNull()
    expect(result.cosine ?? 1).toBeLessThan(1)
    expect(result.iterationsRun).toBeGreaterThan(0)
    expect(progress[0]).toBe(0)
    expect(maxAbsDiff(original, result.image)).toBeLessThanOrEqual(8.5)
  })

  it('can be cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      cloakImage(original, { epsilon: 4, embedder: fakeEmbedder(), signal: controller.signal }),
    ).rejects.toThrow(/cancelled/)
  })
})

describe('audio cloak', () => {
  it('adds masked noise at >= 30 dB SNR focused in 2-7 kHz', () => {
    const voice = syntheticVoice(2)
    const result = cloakAudio(voice, 48_000, { random: mulberry32(5) })
    expect(result.samples).toHaveLength(voice.length)
    expect(result.snrDb).toBeGreaterThan(30)
    expect(result.snrDb).toBeLessThan(80)
    expect(result.focusBandShare).toBeGreaterThan(0.6)
  })

  it('steers speaker features further than plain masked noise at the same SNR floor', () => {
    const voice = syntheticVoice(4)
    const progress: number[] = []
    const result = cloakVoice(voice, 48_000, { random: mulberry32(11), onProgress: (p) => progress.push(p.iteration) })
    expect(result.snrDb).toBeGreaterThanOrEqual(AUDIO_SHIELD.targetSnrDb - 0.5)
    expect(result.speakerSimilarity).toBeLessThan(result.baselineSimilarity)
    expect(result.speakerSimilarity).toBeLessThan(speakerSimilarity(voice, voice, 48_000))
    expect(result.iterationsRun).toBeGreaterThan(0)
    expect(progress.at(-1)).toBe(result.iterationsRun)
  }, 30_000)
})

describe('speaker features', () => {
  it('scores a voice as identical to itself and different from another voice', () => {
    const a = syntheticVoice(3)
    const b = syntheticVoice(3, 48_000, 99).map((s, i) => s * (1 + 0.3 * Math.sin(i / 3)))
    expect(speakerSimilarity(a, a, 48_000)).toBeCloseTo(1, 6)
    expect(speakerSimilarity(a, b, 48_000)).toBeLessThan(0.999)
  })
})

describe('audio watermark', () => {
  const PAYLOAD = '5e1f0a77c3b29d04'
  const voice = syntheticVoice(9)

  it('recovers the payload after 16-bit quantisation', () => {
    const marked = pcm16ToFloat(floatToPcm16(embedAudioWatermark(voice, 48_000, PAYLOAD)))
    const reading = detectAudioWatermark(marked, 48_000)
    expect(reading.detected).toBe(true)
    expect(reading.id).toBe(PAYLOAD)
  })

  it('survives the cloak and mild noise', () => {
    const marked = embedAudioWatermark(cloakAudio(voice, 48_000, { random: mulberry32(8) }).samples, 48_000, PAYLOAD)
    const random = mulberry32(4)
    const noisy = marked.map((s) => s + (random() - 0.5) * 0.004)
    expect(detectAudioWatermark(noisy, 48_000).id).toBe(PAYLOAD)
  })

  it('does not fire on unmarked audio or silence', () => {
    expect(detectAudioWatermark(voice, 48_000).detected).toBe(false)
    expect(detectAudioWatermark(new Float32Array(48_000 * 3), 48_000).detected).toBe(false)
  })

  it('detects presence on clips shorter than one full payload', () => {
    const short = embedAudioWatermark(syntheticVoice(3), 48_000, PAYLOAD)
    const reading = detectAudioWatermark(short, 48_000)
    expect(reading.detected).toBe(true)
    expect(reading.id).toBeNull()
  })
})
