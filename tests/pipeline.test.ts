import { beforeAll, describe, expect, it } from 'vitest'
import { createMemoryKeyStore, getSigningIdentity, resetSigningIdentityCache, type SigningIdentity } from '@/lib/crypto/keys'
import { clonePixels, type PixelBuffer } from '@/lib/media/pixels'
import { readPngChunks, writePng } from '@/lib/media/png-chunks'
import { decodeWav, encodeWav } from '@/lib/media/wav'
import { shieldAudio, shieldImage, shieldVideo } from '@/lib/pipeline/shield'
import { verifyMediaBytes, type VerifyDecoders } from '@/lib/pipeline/verify'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function texturedImage(width: number, height: number): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4)
  const random = seeded(7)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const base = 110 + 60 * Math.sin(x / 9) * Math.cos(y / 13)
      data[i] = base + random() * 30
      data[i + 1] = base * 0.9 + random() * 30
      data[i + 2] = base * 0.7 + random() * 30
      data[i + 3] = 255
    }
  }
  return { width, height, data }
}

function speechLike(seconds: number, sampleRate: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * sampleRate))
  const random = seeded(3)
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate
    const envelope = 0.5 + 0.5 * Math.sin(2 * Math.PI * 4 * t)
    out[i] = envelope * (0.3 * Math.sin(2 * Math.PI * 140 * t) + 0.15 * Math.sin(2 * Math.PI * 2800 * t)) + (random() - 0.5) * 0.02
  }
  return out
}

/** Minimal valid PNG container; the decoder stub supplies pixels, so IDAT content is irrelevant here. */
const stubPng = async (image: PixelBuffer) => {
  const ihdr = new Uint8Array(13)
  const view = new DataView(ihdr.buffer)
  view.setUint32(0, image.width)
  view.setUint32(4, image.height)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return writePng([
    { type: 'IHDR', data: ihdr },
    { type: 'IDAT', data: new Uint8Array([0]) },
    { type: 'IEND', data: new Uint8Array(0) },
  ])
}

function decodersFor(pixels: PixelBuffer): VerifyDecoders {
  return {
    decodeImage: async () => pixels,
    decodeAudio: async () => {
      throw new Error('not used')
    },
  }
}

let identity: SigningIdentity

beforeAll(async () => {
  resetSigningIdentityCache()
  identity = await getSigningIdentity(createMemoryKeyStore())
})

describe('image shield pipeline', () => {
  it('stamps a signed manifest and verifies as authentic', async () => {
    const result = await shieldImage({ image: texturedImage(128, 128), identity, encodePng: stubPng, random: seeded(1) })
    expect(result.watermarked).toBe(true)
    expect(result.quality.psnr).toBeGreaterThan(30)
    expect(readPngChunks(result.file).some((chunk) => chunk.type === 'iTXt')).toBe(true)

    const verification = await verifyMediaBytes(result.file, decodersFor(result.protectedImage))
    expect(verification.kind).toBe('image')
    expect(verification.verdict).toBe('authentic')
    expect(verification.watermark.id).toBe(result.manifest.watermarkId)
  })

  it('reports tampering when a single pixel changes', async () => {
    const result = await shieldImage({ image: texturedImage(96, 96), identity, encodePng: stubPng, random: seeded(2) })
    const edited = clonePixels(result.protectedImage)
    edited.data[0] = edited.data[0] > 128 ? 0 : 255
    const verification = await verifyMediaBytes(result.file, decodersFor(edited))
    expect(verification.verdict).toBe('tampered')
    expect(verification.signatureValid).toBe(true)
    expect(verification.hashMatches).toBe(false)
  })

  it('still finds the watermark when the stamp is stripped', async () => {
    const result = await shieldImage({ image: texturedImage(128, 128), identity, encodePng: stubPng, random: seeded(4) })
    const bare = await stubPng(result.protectedImage)
    const verification = await verifyMediaBytes(bare, decodersFor(result.protectedImage))
    expect(verification.verdict).toBe('stripped')
  })

  it('honours cancellation', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      shieldImage({ image: texturedImage(64, 64), identity, encodePng: stubPng, signal: controller.signal }),
    ).rejects.toThrow()
  })
})

describe('audio shield pipeline', () => {
  const sampleRate = 48_000

  it('produces an authentic WAV whose comment carries the manifest', async () => {
    const result = await shieldAudio({ samples: speechLike(3, sampleRate), sampleRate, identity, random: seeded(5) })
    expect(result.quality.snrDb).toBeGreaterThan(8)
    expect(result.quality.snrDb).toBeLessThan(80)
    expect(decodeWav(result.file).comment).toContain(result.manifest.id)

    const verification = await verifyMediaBytes(result.file, decodersFor(texturedImage(8, 8)))
    expect(verification.kind).toBe('audio')
    expect(verification.verdict).toBe('authentic')
  })

  it('flags a re-saved WAV without its stamp as stripped', async () => {
    const result = await shieldAudio({ samples: speechLike(3, sampleRate), sampleRate, identity, random: seeded(6) })
    const bare = encodeWav(decodeWav(result.file).pcmBytes, sampleRate)
    const verification = await verifyMediaBytes(bare, decodersFor(texturedImage(8, 8)))
    expect(verification.verdict).toBe('stripped')
  })
})

/** An MP4 `ftyp` box followed by filler bytes; enough for sniffing and byte hashing. */
function fakeMp4(length = 4096): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length)
  bytes.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
  const random = seeded(9)
  for (let i = 24; i < length; i++) bytes[i] = Math.floor(random() * 256)
  return bytes
}

describe('video shield pipeline', () => {
  it('signs the exact bytes and verifies with the sidecar stamp', async () => {
    const video = fakeMp4()
    const result = await shieldVideo({ bytes: video, media: { width: 1280, height: 720, durationSec: 12.345 }, identity })
    expect(result.manifest.kind).toBe('video')
    expect(result.manifest.cloak.method).toBe('signature-only')
    expect(result.manifest.media).toMatchObject({ width: 1280, height: 720, durationSec: 12.35, bytes: video.length })

    const verification = await verifyMediaBytes(video, decodersFor(texturedImage(8, 8)), { sidecarText: result.sidecar })
    expect(verification.kind).toBe('video')
    expect(verification.verdict).toBe('authentic')
  })

  it('reports tampering when one byte of the video changes', async () => {
    const video = fakeMp4()
    const { sidecar } = await shieldVideo({ bytes: video, media: {}, identity })
    const edited = video.slice()
    edited[2000] ^= 0xff
    const verification = await verifyMediaBytes(edited, decodersFor(texturedImage(8, 8)), { sidecarText: sidecar })
    expect(verification.verdict).toBe('tampered')
    expect(verification.signatureValid).toBe(true)
    expect(verification.hashMatches).toBe(false)
  })

  it('explains that a video without its stamp cannot be verified', async () => {
    const verification = await verifyMediaBytes(fakeMp4(), decodersFor(texturedImage(8, 8)))
    expect(verification.kind).toBe('video')
    expect(verification.verdict).not.toBe('authentic')
    expect(verification.reasons.join(' ')).toMatch(/aegis\.json/)
  })

  it('rejects a photo stamp presented for a video', async () => {
    const image = await shieldImage({ image: texturedImage(64, 64), identity, encodePng: stubPng, random: seeded(8) })
    const verification = await verifyMediaBytes(fakeMp4(), decodersFor(texturedImage(8, 8)), {
      sidecarText: JSON.stringify(image.manifest),
    })
    expect(verification.verdict).toBe('tampered')
  })
})

describe('verifyMediaBytes', () => {
  it('rejects unknown formats', async () => {
    await expect(verifyMediaBytes(new Uint8Array(32), decodersFor(texturedImage(8, 8)))).rejects.toThrow(/Unsupported/)
  })
})
