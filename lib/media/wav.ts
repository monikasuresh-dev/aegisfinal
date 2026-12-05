import { utf8Decode, utf8Encode } from '@/lib/crypto/encoding'

export interface DecodedWav {
  samples: Float32Array
  sampleRate: number
  /** Raw bytes of the `data` chunk (used for content hashing). */
  pcmBytes: Uint8Array
  comment: string | null
}

/** Converts float samples to clamped little-endian 16-bit PCM bytes. */
export function floatToPcm16(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(samples.length * 2)
  const view = new DataView(out.buffer)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true)
  }
  return out
}

export function pcm16ToFloat(pcm: Uint8Array): Float32Array {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  const out = new Float32Array(pcm.byteLength >> 1)
  for (let i = 0; i < out.length; i++) {
    const v = view.getInt16(i * 2, true)
    out[i] = v < 0 ? v / 0x8000 : v / 0x7fff
  }
  return out
}

function writeTag(view: DataView, offset: number, tag: string) {
  for (let i = 0; i < 4; i++) view.setUint8(offset + i, tag.charCodeAt(i))
}

/** Encodes mono 16-bit PCM WAV with an optional `LIST/INFO/ICMT` comment. */
export function encodeWav(pcm: Uint8Array, sampleRate: number, comment?: string): Uint8Array<ArrayBuffer> {
  let list: Uint8Array | null = null
  if (comment) {
    const text = utf8Encode(comment)
    const icmtSize = text.length + 1
    const padded = icmtSize + (icmtSize & 1)
    list = new Uint8Array(4 + 8 + padded)
    const lv = new DataView(list.buffer)
    writeTag(lv, 0, 'INFO')
    writeTag(lv, 4, 'ICMT')
    lv.setUint32(8, icmtSize, true)
    list.set(text, 12)
  }
  const dataPad = pcm.length & 1
  const size = 12 + 24 + (list ? 8 + list.length : 0) + 8 + pcm.length + dataPad
  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  writeTag(view, 0, 'RIFF')
  view.setUint32(4, size - 8, true)
  writeTag(view, 8, 'WAVE')
  writeTag(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  let offset = 36
  if (list) {
    writeTag(view, offset, 'LIST')
    view.setUint32(offset + 4, list.length, true)
    out.set(list, offset + 8)
    offset += 8 + list.length
  }
  writeTag(view, offset, 'data')
  view.setUint32(offset + 4, pcm.length, true)
  out.set(pcm, offset + 8)
  return out
}

function readTag(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
}

function readListComment(list: Uint8Array): string | null {
  if (list.length < 4 || readTag(list, 0) !== 'INFO') return null
  const view = new DataView(list.buffer, list.byteOffset, list.byteLength)
  let offset = 4
  while (offset + 8 <= list.length) {
    const id = readTag(list, offset)
    const size = view.getUint32(offset + 4, true)
    if (offset + 8 + size > list.length) return null
    if (id === 'ICMT') {
      const text = list.subarray(offset + 8, offset + 8 + size)
      const nul = text.indexOf(0)
      return utf8Decode(nul >= 0 ? text.subarray(0, nul) : text)
    }
    offset += 8 + size + (size & 1)
  }
  return null
}

/** Decodes PCM16 WAV (mono or multi-channel, down-mixed). Throws on unsupported input. */
export function decodeWav(bytes: Uint8Array): DecodedWav {
  if (bytes.length < 12 || readTag(bytes, 0) !== 'RIFF' || readTag(bytes, 8) !== 'WAVE') {
    throw new Error('Not a WAV file')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 12
  let channels = 0
  let sampleRate = 0
  let bits = 0
  let format = 0
  let data: Uint8Array | null = null
  let comment: string | null = null
  while (offset + 8 <= bytes.length) {
    const id = readTag(bytes, offset)
    const size = view.getUint32(offset + 4, true)
    const body = bytes.subarray(offset + 8, Math.min(bytes.length, offset + 8 + size))
    if (id === 'fmt ' && body.length >= 16) {
      const fv = new DataView(body.buffer, body.byteOffset, body.byteLength)
      format = fv.getUint16(0, true)
      channels = fv.getUint16(2, true)
      sampleRate = fv.getUint32(4, true)
      bits = fv.getUint16(14, true)
    } else if (id === 'LIST') {
      comment = readListComment(body)
    } else if (id === 'data') {
      data = body
    }
    offset += 8 + size + (size & 1)
  }
  if (!data || !sampleRate || !channels) throw new Error('WAV is missing fmt or data chunk')
  if (format !== 1 || bits !== 16) throw new Error('Only 16-bit PCM WAV is supported for verification')

  const interleaved = pcm16ToFloat(data)
  let samples = interleaved
  if (channels > 1) {
    samples = new Float32Array(Math.floor(interleaved.length / channels))
    for (let i = 0; i < samples.length; i++) {
      let sum = 0
      for (let c = 0; c < channels; c++) sum += interleaved[i * channels + c]
      samples[i] = sum / channels
    }
  }
  return { samples, sampleRate, pcmBytes: data, comment }
}
