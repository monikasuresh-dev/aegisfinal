import { hashPcm, hashPixels, sha256Base64Url } from '@/lib/crypto/hash'
import type { PixelBuffer } from '@/lib/media/pixels'
import { getPngText, isPng } from '@/lib/media/png-chunks'
import { sniffMime } from '@/lib/media/validate'
import { decodeWav, floatToPcm16 } from '@/lib/media/wav'
import { decideVerdict, type VerificationResult, type WatermarkReading } from '@/lib/provenance/verdict'
import { detectAudioWatermark } from '@/lib/shield/audio-watermark'
import { detectImageWatermark } from '@/lib/shield/image-watermark'
import { MANIFEST_KEY } from './shield'

export interface VerifyDecoders {
  decodeImage: (bytes: Uint8Array<ArrayBuffer>) => Promise<PixelBuffer>
  decodeAudio: (bytes: Uint8Array<ArrayBuffer>) => Promise<{ samples: Float32Array; sampleRate: number }>
}

export interface FileVerification extends VerificationResult {
  kind: 'image' | 'audio' | 'video'
}

export interface VerifyOptions {
  /** Detached `.aegis.json` stamp; required to verify a signed video. */
  sidecarText?: string | null
}

const NO_WATERMARK: WatermarkReading = { detected: false, id: null, confidence: 0 }

/** Videos are verified by the exact file bytes against their detached stamp. */
async function verifyVideo(bytes: Uint8Array, sidecarText: string | null): Promise<FileVerification> {
  const result = await decideVerdict({ manifestText: sidecarText, contentHash: await sha256Base64Url(bytes), watermark: NO_WATERMARK })
  if (result.manifest && result.manifest.kind !== 'video') {
    return {
      ...result,
      kind: 'video',
      verdict: 'tampered',
      headline: 'This stamp belongs to a different file',
      reasons: [`The stamp was issued for ${result.manifest.kind === 'image' ? 'a photo' : 'a voice clip'}, not a video.`],
    }
  }
  if (!sidecarText) {
    return {
      ...result,
      kind: 'video',
      reasons: ['Videos carry their Aegis stamp in a separate .aegis.json file. Add it to check this video, or scan it in the Live Detector.'],
    }
  }
  return { ...result, kind: 'video' }
}

/**
 * Checks a file against all three provenance layers. Containers that cannot
 * carry a stamp (JPEG, MP3, …) still get a watermark scan, so a re-encoded
 * copy of a protected original is reported as "stripped" rather than unknown.
 * A detached sidecar stamp, or an MP4/MOV container, routes the file to
 * byte-exact video verification instead.
 */
export async function verifyMediaBytes(
  bytes: Uint8Array<ArrayBuffer>,
  decoders: VerifyDecoders,
  { sidecarText = null }: VerifyOptions = {},
): Promise<FileVerification> {
  const mime = sniffMime(bytes.subarray(0, 16))
  if (!mime) throw new Error('Unsupported file type. Use a PNG, JPEG, WebP, WAV, MP3, M4A, OGG, FLAC, MP4, MOV or WebM file.')

  if (sidecarText !== null || mime === 'video/mp4' || mime === 'video/quicktime') {
    return verifyVideo(bytes, sidecarText)
  }

  if (mime.startsWith('image/')) {
    const image = await decoders.decodeImage(bytes)
    const result = await decideVerdict({
      manifestText: isPng(bytes) ? getPngText(bytes, MANIFEST_KEY) : null,
      contentHash: await hashPixels(image),
      watermark: detectImageWatermark(image),
    })
    return { ...result, kind: 'image' }
  }

  if (mime === 'audio/wav') {
    const wav = decodeWav(bytes)
    const result = await decideVerdict({
      manifestText: wav.comment,
      contentHash: await hashPcm(wav.pcmBytes),
      watermark: detectAudioWatermark(wav.samples, wav.sampleRate),
    })
    return { ...result, kind: 'audio' }
  }

  if (mime.startsWith('audio/') || mime === 'video/webm') {
    const { samples, sampleRate } = await decoders.decodeAudio(bytes)
    const result = await decideVerdict({
      manifestText: null,
      contentHash: await hashPcm(floatToPcm16(samples)),
      watermark: detectAudioWatermark(samples, sampleRate),
    })
    return { ...result, kind: 'audio' }
  }

  throw new Error('Unsupported file type. Use a photo, voice clip or video.')
}
