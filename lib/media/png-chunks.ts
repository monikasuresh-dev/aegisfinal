import { utf8Decode, utf8Encode } from '@/lib/crypto/encoding'

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]
const MAX_CHUNKS = 10_000

export interface PngChunk {
  type: string
  data: Uint8Array
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array, seed = 0xffffffff): number {
  let crc = seed
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)
}

/** Parses PNG chunks, validating structure and CRCs. Throws on malformed input. */
export function readPngChunks(bytes: Uint8Array): PngChunk[] {
  if (!isPng(bytes)) throw new Error('Not a PNG file')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks: PngChunk[] = []
  let offset = 8
  while (offset + 12 <= bytes.length) {
    if (chunks.length >= MAX_CHUNKS) throw new Error('Too many PNG chunks')
    const length = view.getUint32(offset)
    const end = offset + 12 + length
    if (end > bytes.length) throw new Error('Truncated PNG chunk')
    const typeBytes = bytes.subarray(offset + 4, offset + 8)
    const data = bytes.subarray(offset + 8, offset + 8 + length)
    const expected = view.getUint32(offset + 8 + length)
    const crcInput = bytes.subarray(offset + 4, offset + 8 + length)
    if (crc32(crcInput) !== expected) throw new Error('PNG chunk CRC mismatch')
    const type = String.fromCharCode(...typeBytes)
    chunks.push({ type, data })
    offset = end
    if (type === 'IEND') break
  }
  if (chunks.at(-1)?.type !== 'IEND') throw new Error('PNG is missing IEND')
  return chunks
}

export function writePng(chunks: PngChunk[]): Uint8Array<ArrayBuffer> {
  const total = 8 + chunks.reduce((sum, c) => sum + 12 + c.data.length, 0)
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  out.set(PNG_SIGNATURE, 0)
  let offset = 8
  for (const { type, data } of chunks) {
    view.setUint32(offset, data.length)
    for (let i = 0; i < 4; i++) out[offset + 4 + i] = type.charCodeAt(i)
    out.set(data, offset + 8)
    view.setUint32(offset + 8 + data.length, crc32(out.subarray(offset + 4, offset + 8 + data.length)))
    offset += 12 + data.length
  }
  return out
}

function encodeITxt(keyword: string, text: string): Uint8Array {
  const key = utf8Encode(keyword)
  const body = utf8Encode(text)
  // keyword \0 compressionFlag compressionMethod languageTag\0 translatedKeyword\0 text
  const out = new Uint8Array(key.length + 5 + body.length)
  out.set(key, 0)
  out.set(body, key.length + 5)
  return out
}

function decodeITxt(data: Uint8Array): { keyword: string; text: string } | null {
  const nul = data.indexOf(0)
  if (nul <= 0 || nul + 2 >= data.length) return null
  if (data[nul + 1] !== 0) return null // compressed iTXt is not produced by Aegis
  const langEnd = data.indexOf(0, nul + 3)
  if (langEnd < 0) return null
  const translatedEnd = data.indexOf(0, langEnd + 1)
  if (translatedEnd < 0) return null
  return { keyword: utf8Decode(data.subarray(0, nul)), text: utf8Decode(data.subarray(translatedEnd + 1)) }
}

/** Returns a new PNG with a single iTXt `keyword` chunk (replacing any previous one) before IEND. */
export function setPngText(bytes: Uint8Array, keyword: string, text: string): Uint8Array<ArrayBuffer> {
  const chunks = readPngChunks(bytes).filter((c) => !(c.type === 'iTXt' && decodeITxt(c.data)?.keyword === keyword))
  const iend = chunks.length - 1
  chunks.splice(iend, 0, { type: 'iTXt', data: encodeITxt(keyword, text) })
  return writePng(chunks)
}

export function getPngText(bytes: Uint8Array, keyword: string): string | null {
  for (const chunk of readPngChunks(bytes)) {
    if (chunk.type !== 'iTXt') continue
    const decoded = decodeITxt(chunk.data)
    if (decoded?.keyword === keyword) return decoded.text
  }
  return null
}
