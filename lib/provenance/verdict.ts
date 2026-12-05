import type { Manifest } from './manifest'
import { parseManifest, verifyManifestSignature } from './manifest'

export type Verdict = 'authentic' | 'tampered' | 'stripped' | 'unprotected'

export interface WatermarkReading {
  detected: boolean
  /** Recovered 64-bit payload (hex) when detected. */
  id: string | null
  /** 0..1 detection confidence. */
  confidence: number
}

export interface VerificationInput {
  manifestText: string | null
  contentHash: string
  watermark: WatermarkReading
}

export interface VerificationResult {
  verdict: Verdict
  headline: string
  reasons: string[]
  manifest: Manifest | null
  signatureValid: boolean
  hashMatches: boolean
  watermark: WatermarkReading
}

/**
 * Combines the three independent provenance signals into one verdict:
 * signed manifest, content hash, and the in-pixel / in-audio watermark.
 */
export async function decideVerdict({ manifestText, contentHash, watermark }: VerificationInput): Promise<VerificationResult> {
  const base = { watermark, manifest: null, signatureValid: false, hashMatches: false }

  if (!manifestText) {
    if (watermark.detected) {
      return {
        ...base,
        verdict: 'stripped',
        headline: 'Protected original, provenance stamp removed',
        reasons: [
          `An Aegis watermark (id ${watermark.id ?? 'unknown'}) is still embedded in the content.`,
          'The signed stamp was stripped, which happens when a file is re-encoded or screenshotted.',
        ],
      }
    }
    return {
      ...base,
      verdict: 'unprotected',
      headline: 'No Aegis protection found',
      reasons: ['This file has no provenance stamp and no Aegis watermark. That does not prove it is fake.'],
    }
  }

  const parsed = parseManifest(manifestText)
  if (!parsed.ok) {
    return {
      ...base,
      verdict: 'tampered',
      headline: 'Provenance stamp is corrupted',
      reasons: [parsed.error, 'A damaged stamp cannot vouch for this content.'],
    }
  }

  const manifest = parsed.manifest
  const signatureValid = await verifyManifestSignature(manifest)
  const hashMatches = manifest.contentHash === contentHash
  const result = { ...base, manifest, signatureValid, hashMatches }

  if (!signatureValid) {
    return {
      ...result,
      verdict: 'tampered',
      headline: 'Signature does not match',
      reasons: ['The provenance stamp was edited after signing or was forged.'],
    }
  }
  if (!hashMatches) {
    return {
      ...result,
      verdict: 'tampered',
      headline: 'Content was modified after protection',
      reasons: [
        'The signature is genuine, but the pixels or audio samples no longer match the signed fingerprint.',
        watermark.detected && watermark.id === manifest.watermarkId
          ? 'The watermark still matches, so this file was derived from the protected original.'
          : 'The watermark no longer matches the stamp.',
      ],
    }
  }
  return {
    ...result,
    verdict: 'authentic',
    headline: 'Authentic and unmodified',
    reasons: [
      'The signature is valid for the embedded public key.',
      'The content fingerprint matches exactly.',
      watermark.detected && watermark.id === manifest.watermarkId
        ? 'The embedded watermark matches the stamp.'
        : 'The watermark could not be confirmed, but the exact hash match is conclusive.',
    ],
  }
}
