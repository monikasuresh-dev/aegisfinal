import { toBase64Url } from './encoding'

export interface PixelBuffer {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

export async function sha256(data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const digest = await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>)
  return new Uint8Array(digest)
}

export async function sha256Base64Url(data: Uint8Array): Promise<string> {
  return toBase64Url(await sha256(data))
}

/**
 * Hash of decoded pixels (dimensions + RGBA), not file bytes. Re-saving the
 * file or editing metadata keeps the hash; changing a single pixel breaks it.
 */
export async function hashPixels(image: PixelBuffer): Promise<string> {
  const header = new Uint8Array(8)
  const view = new DataView(header.buffer)
  view.setUint32(0, image.width)
  view.setUint32(4, image.height)
  const payload = new Uint8Array(8 + image.data.length)
  payload.set(header, 0)
  payload.set(image.data, 8)
  return sha256Base64Url(payload)
}

/** Hash of the 16-bit PCM sample bytes of a WAV `data` chunk. */
export async function hashPcm(pcmBytes: Uint8Array): Promise<string> {
  return sha256Base64Url(pcmBytes)
}
