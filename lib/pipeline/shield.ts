import { IMAGE_SHIELD } from '@/lib/config'
import { hashPcm, hashPixels, sha256Base64Url } from '@/lib/crypto/hash'
import type { SigningIdentity } from '@/lib/crypto/keys'
import { flattenAlpha, type PixelBuffer } from '@/lib/media/pixels'
import { setPngText } from '@/lib/media/png-chunks'
import { encodeWav, floatToPcm16 } from '@/lib/media/wav'
import { createSignedManifest, serializeManifest, watermarkIdFor, type Manifest } from '@/lib/provenance/manifest'
import type { VoiceCloakProgress } from '@/lib/shield/audio-cloak'
import { embedAudioWatermark } from '@/lib/shield/audio-watermark'
import type { FaceBox } from '@/lib/shield/face-region'
import { cloakImage, type CloakProgress, type Embedder } from '@/lib/shield/image-cloak'
import { canWatermark, embedImageWatermark } from '@/lib/shield/image-watermark'
import { psnr, snrDb, ssim } from '@/lib/shield/metrics'
import { inlineVoiceCloaker, type VoiceCloaker } from '@/lib/shield/voice-cloak-client'

/** PNG iTXt keyword and WAV comment carrying the signed manifest. */
export const MANIFEST_KEY = 'aegis-manifest'

export interface ImageShieldInput {
  image: PixelBuffer
  epsilon?: number
  embedder?: Embedder | null
  /** Detected face; when present the cloak targets it rather than the whole photo. */
  face?: FaceBox | null
  identity: SigningIdentity
  /** Lossless PNG encoder (canvas in the browser, a stub in tests). */
  encodePng: (image: PixelBuffer) => Promise<Uint8Array<ArrayBuffer>>
  onProgress?: (progress: CloakProgress) => void
  signal?: AbortSignal
  random?: () => number
}

export interface ImageShieldResult {
  original: PixelBuffer
  protectedImage: PixelBuffer
  file: Uint8Array<ArrayBuffer>
  manifest: Manifest
  quality: { psnr: number; ssim: number }
  /** Embedding cosine between original and cloaked copy; null when the model-free cloak ran. */
  embeddingCosine: number | null
  /** The face the cloak targeted, or null when it protected the whole photo. */
  face: FaceBox | null
  watermarked: boolean
}

/**
 * Cloak → watermark → fingerprint → sign → stamp. The watermark is applied last
 * so the cloak cannot weaken it, and the hash covers the exact pixels shipped.
 */
export async function shieldImage({
  image,
  epsilon = IMAGE_SHIELD.defaultEpsilon,
  embedder = null,
  face = null,
  identity,
  encodePng,
  onProgress,
  signal,
  random,
}: ImageShieldInput): Promise<ImageShieldResult> {
  const original = flattenAlpha(image)
  const id = crypto.randomUUID()
  const watermarkId = await watermarkIdFor(id)

  const cloak = await cloakImage(original, { epsilon, embedder, face, onProgress, signal, random })
  signal?.throwIfAborted()

  const watermarked = canWatermark(cloak.image)
  const protectedImage = watermarked ? embedImageWatermark(cloak.image, watermarkId) : cloak.image

  const manifest = await createSignedManifest(
    {
      id,
      kind: 'image',
      contentHash: await hashPixels(protectedImage),
      cloak: { method: face ? 'face-targeted-spsa' : 'jnd-spsa-embedding', epsilon, iterations: cloak.iterationsRun },
      media: { width: protectedImage.width, height: protectedImage.height },
    },
    identity,
  )
  const png = await encodePng(protectedImage)

  return {
    original,
    protectedImage,
    file: setPngText(png, MANIFEST_KEY, serializeManifest(manifest)),
    manifest,
    quality: { psnr: psnr(original, protectedImage), ssim: ssim(original, protectedImage) },
    embeddingCosine: cloak.cosine,
    face,
    watermarked,
  }
}

export interface AudioShieldInput {
  samples: Float32Array
  sampleRate: number
  identity: SigningIdentity
  random?: () => number
  /** Where the speaker-targeted optimiser runs; defaults to the calling thread. */
  cloak?: VoiceCloaker
  onProgress?: (progress: VoiceCloakProgress) => void
}

export interface AudioShieldResult {
  original: Float32Array
  protectedSamples: Float32Array
  file: Uint8Array<ArrayBuffer>
  manifest: Manifest
  quality: { snrDb: number; focusBandShare: number }
  /** Speaker-feature similarity to the original voice: before steering (baseline) and after. */
  speaker: { similarity: number; baselineSimilarity: number }
}

/** Speaker-targeted masked noise → echo watermark → 16-bit PCM fingerprint → sign → WAV comment. */
export async function shieldAudio({
  samples,
  sampleRate,
  identity,
  random,
  cloak = inlineVoiceCloaker(random),
  onProgress,
}: AudioShieldInput): Promise<AudioShieldResult> {
  const id = crypto.randomUUID()
  const voice = await cloak(samples, sampleRate, onProgress)
  const protectedSamples = embedAudioWatermark(voice.samples, sampleRate, await watermarkIdFor(id))
  const pcm = floatToPcm16(protectedSamples)

  const manifest = await createSignedManifest(
    {
      id,
      kind: 'audio',
      contentHash: await hashPcm(pcm),
      cloak: { method: 'speaker-spsa-masked-noise', epsilon: 0, iterations: voice.iterationsRun },
      media: { sampleRate, durationSec: Math.round((samples.length / sampleRate) * 100) / 100 },
    },
    identity,
  )

  return {
    original: samples,
    protectedSamples,
    file: encodeWav(pcm, sampleRate, serializeManifest(manifest)),
    manifest,
    quality: { snrDb: snrDb(samples, protectedSamples), focusBandShare: voice.focusBandShare },
    speaker: { similarity: voice.speakerSimilarity, baselineSimilarity: voice.baselineSimilarity },
  }
}

export interface VideoShieldInput {
  /** The exact bytes of the video file being published. */
  bytes: Uint8Array
  media: { width?: number; height?: number; durationSec?: number }
  identity: SigningIdentity
}

export interface VideoShieldResult {
  manifest: Manifest
  /** Detached stamp to publish alongside the untouched video. */
  sidecar: string
}

/**
 * Videos are signed, not re-encoded: browser encoders are lossy, so the stamp
 * covers the file's exact bytes and travels as a detached `.aegis.json`.
 */
export async function shieldVideo({ bytes, media, identity }: VideoShieldInput): Promise<VideoShieldResult> {
  const manifest = await createSignedManifest(
    {
      kind: 'video',
      contentHash: await sha256Base64Url(bytes),
      cloak: { method: 'signature-only', epsilon: 0, iterations: 0 },
      media: {
        ...(media.width ? { width: media.width } : {}),
        ...(media.height ? { height: media.height } : {}),
        ...(media.durationSec !== undefined ? { durationSec: Math.round(media.durationSec * 100) / 100 } : {}),
        bytes: bytes.length,
      },
    },
    identity,
  )
  return { manifest, sidecar: serializeManifest(manifest) }
}
