import { beforeAll, describe, expect, it } from 'vitest'
import { createMemoryKeyStore, getSigningIdentity, resetSigningIdentityCache, type SigningIdentity } from '@/lib/crypto/keys'
import { createSignedManifest, parseManifest, serializeManifest, verifyManifestSignature, type Manifest } from '@/lib/provenance/manifest'
import { decideVerdict } from '@/lib/provenance/verdict'

const HASH = 'A'.repeat(43)
const noWatermark = { detected: false, id: null, confidence: 0 }

let identity: SigningIdentity
let manifest: Manifest

beforeAll(async () => {
  resetSigningIdentityCache()
  identity = await getSigningIdentity(createMemoryKeyStore())
  manifest = await createSignedManifest(
    {
      kind: 'image',
      contentHash: HASH,
      cloak: { method: 'jnd-spsa-embedding', epsilon: 4, iterations: 12 },
      media: { width: 512, height: 512 },
    },
    identity,
  )
})

describe('manifest', () => {
  it('round-trips through serialisation and validates', async () => {
    const parsed = parseManifest(serializeManifest(manifest))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(await verifyManifestSignature(parsed.manifest)).toBe(true)
  })

  it('rejects malformed, oversized and extended manifests', () => {
    expect(parseManifest('{not json').ok).toBe(false)
    expect(parseManifest('x'.repeat(10_000)).ok).toBe(false)
    expect(parseManifest(JSON.stringify({ ...manifest, extra: true })).ok).toBe(false)
    expect(parseManifest(JSON.stringify({ ...manifest, v: 2 })).ok).toBe(false)
  })

  it('detects an edited field via the signature', async () => {
    expect(await verifyManifestSignature({ ...manifest, createdAt: new Date(0).toISOString() })).toBe(false)
  })

  it('detects a swapped watermark id', async () => {
    expect(await verifyManifestSignature({ ...manifest, watermarkId: '0'.repeat(16) })).toBe(false)
  })
})

describe('verdict', () => {
  const text = () => serializeManifest(manifest)

  it('authentic when signature and hash match', async () => {
    const result = await decideVerdict({
      manifestText: text(),
      contentHash: HASH,
      watermark: { detected: true, id: manifest.watermarkId, confidence: 0.9 },
    })
    expect(result.verdict).toBe('authentic')
  })

  it('tampered when content differs', async () => {
    const result = await decideVerdict({ manifestText: text(), contentHash: 'B'.repeat(43), watermark: noWatermark })
    expect(result.verdict).toBe('tampered')
    expect(result.signatureValid).toBe(true)
    expect(result.hashMatches).toBe(false)
  })

  it('tampered when the manifest is forged', async () => {
    const forged = JSON.stringify({ ...manifest, contentHash: 'C'.repeat(43) })
    const result = await decideVerdict({ manifestText: forged, contentHash: 'C'.repeat(43), watermark: noWatermark })
    expect(result.verdict).toBe('tampered')
    expect(result.signatureValid).toBe(false)
  })

  it('tampered when the manifest is corrupted', async () => {
    const result = await decideVerdict({ manifestText: '{"v":1', contentHash: HASH, watermark: noWatermark })
    expect(result.verdict).toBe('tampered')
  })

  it('stripped when only the watermark survives', async () => {
    const result = await decideVerdict({
      manifestText: null,
      contentHash: HASH,
      watermark: { detected: true, id: manifest.watermarkId, confidence: 0.8 },
    })
    expect(result.verdict).toBe('stripped')
  })

  it('unprotected when nothing is found', async () => {
    const result = await decideVerdict({ manifestText: null, contentHash: HASH, watermark: noWatermark })
    expect(result.verdict).toBe('unprotected')
  })
})
