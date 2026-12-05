import { LIMITS } from '@/lib/config'

export type MediaKind = 'image' | 'audio' | 'video'

export type SniffedMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'
  | 'audio/wav'
  | 'audio/mpeg'
  | 'audio/ogg'
  | 'audio/flac'
  | 'audio/mp4'
  | 'video/webm'
  | 'video/mp4'
  | 'video/quicktime'

const ACCEPTED: Record<MediaKind, readonly SniffedMime[]> = {
  image: ['image/png', 'image/jpeg', 'image/webp'],
  audio: ['audio/wav', 'audio/mpeg', 'audio/ogg', 'audio/flac', 'audio/mp4', 'video/webm', 'video/mp4'],
  video: ['video/webm', 'video/mp4', 'video/quicktime'],
}

const MAX_BYTES: Record<MediaKind, number> = {
  image: LIMITS.maxImageBytes,
  audio: LIMITS.maxAudioBytes,
  video: LIMITS.maxVideoBytes,
}

/** `accept` attribute hints for file inputs (the real check is `validateMediaFile`). */
export const ACCEPT_ATTR: Record<MediaKind, string> = {
  image: 'image/png,image/jpeg,image/webp',
  audio: 'audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm',
  video: 'video/mp4,video/webm,video/quicktime',
}

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end))

/** Identifies a file by its magic bytes, never by extension or reported MIME type. */
export function sniffMime(header: Uint8Array): SniffedMime | null {
  const b = header
  if (b.length < 12) return null
  if (b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'image/png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp'
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE') return 'audio/wav'
  if (ascii(b, 0, 4) === 'GIF8') return 'image/gif'
  if (ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg'
  if (ascii(b, 0, 4) === 'OggS') return 'audio/ogg'
  if (ascii(b, 0, 4) === 'fLaC') return 'audio/flac'
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm'
  if (ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12)
    if (brand === 'M4A ' || brand === 'M4B ') return 'audio/mp4'
    if (brand === 'qt  ') return 'video/quicktime'
    return 'video/mp4'
  }
  return null
}

export type ValidationResult = { ok: true; mime: SniffedMime } | { ok: false; error: string }

const LABEL: Record<MediaKind, string> = {
  image: 'PNG, JPEG or WebP image',
  audio: 'WAV, MP3, M4A, OGG, FLAC or WebM audio file',
  video: 'MP4, WebM or MOV video',
}

export async function validateMediaFile(file: Blob, kind: MediaKind): Promise<ValidationResult> {
  if (file.size === 0) return { ok: false, error: 'The file is empty.' }
  if (file.size > MAX_BYTES[kind]) {
    return { ok: false, error: `The file is larger than ${Math.round(MAX_BYTES[kind] / 1024 / 1024)} MB.` }
  }
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const mime = sniffMime(header)
  if (!mime || !ACCEPTED[kind].includes(mime)) {
    return { ok: false, error: `This doesn't look like a ${LABEL[kind]}. The file contents were checked, not just its name.` }
  }
  return { ok: true, mime }
}
