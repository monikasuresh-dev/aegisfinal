import { AUDIO_SHIELD, LIMITS } from '@/lib/config'
import { fitWithin, type PixelBuffer } from './pixels'

/** Browser-only decode/encode helpers. Pure DSP lives elsewhere so it stays testable in Node. */

function canvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  return element
}

function context2d(target: OffscreenCanvas | HTMLCanvasElement) {
  const ctx = target.getContext('2d', { willReadFrequently: true }) as
    | OffscreenCanvasRenderingContext2D
    | CanvasRenderingContext2D
    | null
  if (!ctx) throw new Error('Canvas 2D is not available in this browser')
  return ctx
}

export interface DecodedImage {
  image: PixelBuffer
  /** True when the source was larger than the shield limit and was downscaled. */
  downscaled: boolean
}

export interface DecodeImageOptions {
  maxSide?: number
  /**
   * Skip colour-profile conversion so the decoded pixels are bit-identical to
   * the stored ones. Required when re-hashing a file for verification.
   */
  exact?: boolean
}

/** Decodes an image file into straight-alpha RGBA, honouring EXIF orientation. */
export async function decodeImageFile(
  file: Blob,
  { maxSide = LIMITS.maxImageSide, exact = false }: DecodeImageOptions = {},
): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
    premultiplyAlpha: 'none',
    colorSpaceConversion: exact ? 'none' : 'default',
  })
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide)
    const target = canvas(width, height)
    const ctx = context2d(target)
    ctx.drawImage(bitmap, 0, 0, width, height)
    const { data } = ctx.getImageData(0, 0, width, height)
    return {
      image: { width, height, data: new Uint8ClampedArray(data) },
      downscaled: width !== bitmap.width || height !== bitmap.height,
    }
  } finally {
    bitmap.close()
  }
}

/** Lossless PNG encode, so the watermark survives the save. */
export async function encodePng(image: PixelBuffer): Promise<Uint8Array<ArrayBuffer>> {
  const target = canvas(image.width, image.height)
  const ctx = context2d(target)
  const data = new Uint8ClampedArray(image.width * image.height * 4)
  data.set(image.data)
  ctx.putImageData(new ImageData(data, image.width, image.height), 0, 0)
  const blob =
    'convertToBlob' in target
      ? await target.convertToBlob({ type: 'image/png' })
      : await new Promise<Blob>((resolve, reject) =>
          target.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png'),
        )
  return new Uint8Array(await blob.arrayBuffer())
}

export interface DecodedAudio {
  samples: Float32Array
  sampleRate: number
}

/** Decodes any browser-supported audio file to mono PCM at the shield sample rate. */
export async function decodeAudioFile(file: Blob, sampleRate: number = AUDIO_SHIELD.sampleRate): Promise<DecodedAudio> {
  const bytes = await file.arrayBuffer()
  const probe = new OfflineAudioContext(1, 1, sampleRate)
  const decoded = await probe.decodeAudioData(bytes)
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * sampleRate)), sampleRate)
  const source = offline.createBufferSource()
  source.buffer = decoded
  source.connect(offline.destination)
  source.start()
  const rendered = await offline.startRendering()
  return { samples: rendered.getChannelData(0).slice(), sampleRate }
}

/** Triggers a download without leaking the object URL. */
export function downloadBytes(bytes: Uint8Array<ArrayBuffer> | string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

/** Draws a pixel buffer into an on-screen canvas (used for previews and diff maps). */
export function paintToCanvas(target: HTMLCanvasElement, image: PixelBuffer) {
  target.width = image.width
  target.height = image.height
  const data = new Uint8ClampedArray(image.width * image.height * 4)
  data.set(image.data)
  context2d(target).putImageData(new ImageData(data, image.width, image.height), 0, 0)
}

export function safeBaseName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '')
  return (base || 'media').slice(0, 60)
}

export interface VideoMetadata {
  width: number
  height: number
  durationSec: number
}

/** Reads dimensions and duration without decoding frames; resolves zeros if the browser cannot parse the container. */
export function readVideoMetadata(file: Blob): Promise<VideoMetadata> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.preload = 'metadata'
  video.muted = true
  return new Promise<VideoMetadata>((resolve) => {
    const finish = (meta: VideoMetadata) => {
      URL.revokeObjectURL(url)
      video.removeAttribute('src')
      resolve(meta)
    }
    video.onloadedmetadata = () =>
      finish({
        width: video.videoWidth,
        height: video.videoHeight,
        durationSec: Number.isFinite(video.duration) ? video.duration : 0,
      })
    video.onerror = () => finish({ width: 0, height: 0, durationSec: 0 })
    video.src = url
  })
}
