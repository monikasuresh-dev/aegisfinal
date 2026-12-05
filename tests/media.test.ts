import { describe, expect, it } from 'vitest'
import { crc32, getPngText, readPngChunks, setPngText, writePng } from '@/lib/media/png-chunks'
import { decodeWav, encodeWav, floatToPcm16 } from '@/lib/media/wav'
import { sniffMime, validateMediaFile } from '@/lib/media/validate'

function minimalPng() {
  const ihdr = new Uint8Array(13)
  const view = new DataView(ihdr.buffer)
  view.setUint32(0, 1)
  view.setUint32(4, 1)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return writePng([
    { type: 'IHDR', data: ihdr },
    { type: 'IDAT', data: new Uint8Array([1, 2, 3]) },
    { type: 'IEND', data: new Uint8Array() },
  ])
}

describe('crc32', () => {
  it('matches the reference value for "IEND"', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082)
  })
})

describe('png text chunks', () => {
  it('inserts, reads and replaces a keyword before IEND', () => {
    const once = setPngText(minimalPng(), 'aegis:manifest', '{"a":1}')
    expect(getPngText(once, 'aegis:manifest')).toBe('{"a":1}')
    const twice = setPngText(once, 'aegis:manifest', 'héllo ✓')
    const chunks = readPngChunks(twice)
    expect(chunks.filter((c) => c.type === 'iTXt')).toHaveLength(1)
    expect(chunks.at(-1)?.type).toBe('IEND')
    expect(getPngText(twice, 'aegis:manifest')).toBe('héllo ✓')
  })

  it('returns null when absent and rejects corruption', () => {
    const png = minimalPng()
    expect(getPngText(png, 'aegis:manifest')).toBeNull()
    const corrupted = png.slice()
    corrupted[20] ^= 0xff
    expect(() => readPngChunks(corrupted)).toThrow(/CRC/)
    expect(() => readPngChunks(new Uint8Array(20))).toThrow()
  })
})

describe('wav', () => {
  it('round-trips samples and comment', () => {
    const samples = new Float32Array(1000).map((_, i) => Math.sin(i / 10) * 0.5)
    const pcm = floatToPcm16(samples)
    const wav = encodeWav(pcm, 48_000, '{"manifest":true}')
    const decoded = decodeWav(wav)
    expect(decoded.sampleRate).toBe(48_000)
    expect(decoded.comment).toBe('{"manifest":true}')
    expect(decoded.pcmBytes).toEqual(pcm)
    expect(Math.max(...decoded.samples.map((s, i) => Math.abs(s - samples[i])))).toBeLessThan(1e-4)
  })

  it('handles odd-length comments and missing comments', () => {
    const pcm = floatToPcm16(new Float32Array(10))
    expect(decodeWav(encodeWav(pcm, 44_100, 'ab')).comment).toBe('ab')
    expect(decodeWav(encodeWav(pcm, 44_100)).comment).toBeNull()
  })

  it('rejects non-WAV input', () => {
    expect(() => decodeWav(new Uint8Array(44))).toThrow()
  })
})

describe('validation', () => {
  const header = (...parts: (string | number[])[]) => {
    const bytes: number[] = []
    for (const p of parts) bytes.push(...(typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p))
    while (bytes.length < 16) bytes.push(0)
    return new Uint8Array(bytes)
  }

  it('sniffs magic bytes', () => {
    expect(sniffMime(minimalPng())).toBe('image/png')
    expect(sniffMime(header([0xff, 0xd8, 0xff]))).toBe('image/jpeg')
    expect(sniffMime(header('RIFF', [0, 0, 0, 0], 'WEBP'))).toBe('image/webp')
    expect(sniffMime(header('RIFF', [0, 0, 0, 0], 'WAVE'))).toBe('audio/wav')
    expect(sniffMime(header('ID3'))).toBe('audio/mpeg')
    expect(sniffMime(header([0, 0, 0, 0], 'ftypM4A '))).toBe('audio/mp4')
    expect(sniffMime(header([0, 0, 0, 0], 'ftypisom'))).toBe('video/mp4')
    expect(sniffMime(header([0x1a, 0x45, 0xdf, 0xa3]))).toBe('video/webm')
    expect(sniffMime(header('hello world'))).toBeNull()
  })

  it('rejects spoofed, empty and oversized files', async () => {
    const spoofed = new Blob([new TextEncoder().encode('<script>alert(1)</script>')], { type: 'image/png' })
    expect((await validateMediaFile(spoofed, 'image')).ok).toBe(false)
    expect((await validateMediaFile(new Blob([]), 'image')).ok).toBe(false)
    const huge = new Blob([new Uint8Array(21 * 1024 * 1024)])
    expect((await validateMediaFile(huge, 'image')).ok).toBe(false)
    const audioAsImage = new Blob([header('RIFF', [0, 0, 0, 0], 'WAVE')])
    expect((await validateMediaFile(audioAsImage, 'image')).ok).toBe(false)
  })

  it('accepts a real PNG', async () => {
    const result = await validateMediaFile(new Blob([minimalPng()]), 'image')
    expect(result).toEqual({ ok: true, mime: 'image/png' })
  })
})
