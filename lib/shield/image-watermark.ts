import { IMAGE_WATERMARK } from '@/lib/config'
import { bitsToBytes, bytesToBits, fromHex, toHex } from '@/lib/crypto/encoding'
import { dct8x8, idct8x8, ZIGZAG } from '@/lib/dsp/dct'
import { mulberry32, seedFromString } from '@/lib/dsp/prng'
import { clonePixels, luma, type PixelBuffer } from '@/lib/media/pixels'
import type { WatermarkReading } from '@/lib/provenance/verdict'

/**
 * Blind spread-spectrum watermark in mid-band 8x8 luminance DCT coefficients.
 *
 * The chip layout uses a public scheme seed (not a secret key) so any Aegis
 * verifier can detect the mark even after the signed manifest is stripped.
 * Authenticity still comes from the ECDSA signature, not the watermark.
 */
const SCHEME_SEED = 'aegis-image-watermark-v1'
const { payloadBits, repetition, strength, minAgreement, minMeanZ } = IMAGE_WATERMARK
const CODED_BITS = payloadBits * repetition
const BAND = ZIGZAG.slice(IMAGE_WATERMARK.coefficientBand[0], IMAGE_WATERMARK.coefficientBand[1] + 1)

interface ChipPlan {
  coded: Uint16Array
  sign: Int8Array
}

const planCache = new Map<string, ChipPlan>()

/** Balanced, shuffled assignment of every chip to a coded bit, with a ±1 spreading sign. */
function chipPlan(blockCount: number, key: string): ChipPlan {
  const cached = planCache.get(key)
  if (cached) return cached
  const total = blockCount * BAND.length
  const random = mulberry32(seedFromString(`${SCHEME_SEED}:${key}`))
  const coded = new Uint16Array(total)
  for (let i = 0; i < total; i++) coded[i] = i % CODED_BITS
  for (let i = total - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const t = coded[i]
    coded[i] = coded[j]
    coded[j] = t
  }
  const sign = new Int8Array(total)
  for (let i = 0; i < total; i++) sign[i] = random() < 0.5 ? -1 : 1
  const plan = { coded, sign }
  if (planCache.size > 8) planCache.clear()
  planCache.set(key, plan)
  return plan
}

function forEachBlock(image: PixelBuffer, visit: (block: Float64Array, bx: number, by: number, index: number) => void) {
  const bw = Math.floor(image.width / 8)
  const bh = Math.floor(image.height / 8)
  const block = new Float64Array(64)
  const { data, width } = image
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const p = ((by * 8 + y) * width + bx * 8 + x) * 4
          block[y * 8 + x] = luma(data[p], data[p + 1], data[p + 2])
        }
      }
      visit(block, bx, by, by * bw + bx)
    }
  }
  return { bw, bh }
}

function blockStd(block: Float64Array) {
  let sum = 0
  let sq = 0
  for (let i = 0; i < 64; i++) {
    sum += block[i]
    sq += block[i] * block[i]
  }
  const mean = sum / 64
  return Math.sqrt(Math.max(0, sq / 64 - mean * mean))
}

export function canWatermark(image: PixelBuffer) {
  return image.width >= 64 && image.height >= 64
}

/** Embeds a 64-bit payload (16 hex chars). Returns a new image. */
export function embedImageWatermark(image: PixelBuffer, payloadHex: string): PixelBuffer {
  const bits = bytesToBits(fromHex(payloadHex), payloadBits)
  const out = clonePixels(image)
  const bw = Math.floor(image.width / 8)
  const bh = Math.floor(image.height / 8)
  const plan = chipPlan(bw * bh, `${bw}x${bh}`)
  const original = new Float64Array(64)
  const coef = new Float64Array(64)

  forEachBlock(image, (block, bx, by, index) => {
    original.set(block)
    // Texture masks the mark: busier blocks carry a stronger chip.
    const alpha = strength * Math.min(2, Math.max(0.6, 0.6 + blockStd(block) / 25))
    dct8x8(block, coef)
    for (let k = 0; k < BAND.length; k++) {
      const chip = index * BAND.length + k
      const bit = bits[plan.coded[chip] % payloadBits]
      coef[BAND[k]] += alpha * plan.sign[chip] * (bit ? 1 : -1)
    }
    idct8x8(coef)
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const delta = coef[y * 8 + x] - original[y * 8 + x]
        const p = ((by * 8 + y) * image.width + bx * 8 + x) * 4
        out.data[p] = image.data[p] + delta
        out.data[p + 1] = image.data[p + 1] + delta
        out.data[p + 2] = image.data[p + 2] + delta
      }
    }
  })
  return out
}

export interface ImageWatermarkReading extends WatermarkReading {
  /** Fraction of payload bits whose repetitions agreed. */
  agreement: number
  meanZ: number
}

/** Blind detection: no original image or manifest is needed. */
export function detectImageWatermark(image: PixelBuffer): ImageWatermarkReading {
  if (!canWatermark(image)) return { detected: false, id: null, confidence: 0, agreement: 0, meanZ: 0 }
  const bw = Math.floor(image.width / 8)
  const bh = Math.floor(image.height / 8)
  const plan = chipPlan(bw * bh, `${bw}x${bh}`)
  const correlation = new Float64Array(CODED_BITS)
  const energy = new Float64Array(CODED_BITS)

  forEachBlock(image, (block, _bx, _by, index) => {
    dct8x8(block)
    for (let k = 0; k < BAND.length; k++) {
      const chip = index * BAND.length + k
      const c = block[BAND[k]]
      const target = plan.coded[chip]
      correlation[target] += c * plan.sign[chip]
      energy[target] += c * c
    }
  })

  const z = correlation.map((s, i) => (energy[i] > 0 ? s / Math.sqrt(energy[i]) : 0))
  const bits = new Uint8Array(payloadBits)
  let agreeing = 0
  let absZ = 0
  for (let i = 0; i < payloadBits; i++) {
    let soft = 0
    let positives = 0
    for (let r = 0; r < repetition; r++) {
      const value = z[i + r * payloadBits]
      soft += value
      if (value > 0) positives++
      absZ += Math.abs(value)
    }
    bits[i] = soft > 0 ? 1 : 0
    if (positives === 0 || positives === repetition) agreeing++
  }
  const agreement = agreeing / payloadBits
  const meanZ = absZ / CODED_BITS
  const detected = agreement >= minAgreement && meanZ >= minMeanZ
  const confidence = Math.min(1, Math.max(0, (agreement - 0.25) / 0.75)) * Math.min(1, meanZ / (minMeanZ * 2))
  return { detected, id: detected ? toHex(bitsToBytes(bits)) : null, confidence, agreement, meanZ }
}
