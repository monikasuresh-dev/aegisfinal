import { beforeEach, describe, expect, it } from 'vitest'
import {
  bitsToBytes,
  bytesToBits,
  canonicalJson,
  fromBase64Url,
  fromHex,
  toBase64Url,
  toHex,
} from '@/lib/crypto/encoding'
import { hashPixels } from '@/lib/crypto/hash'
import { createMemoryKeyStore, getSigningIdentity, resetSigningIdentityCache } from '@/lib/crypto/keys'
import { signPayload, verifyPayload } from '@/lib/crypto/sign'

describe('encoding', () => {
  it('round-trips base64url and hex', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255])
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes)
    expect(toBase64Url(bytes)).not.toMatch(/[+/=]/)
    expect(fromHex(toHex(bytes))).toEqual(bytes)
  })

  it('rejects malformed input', () => {
    expect(() => fromBase64Url('abc$')).toThrow()
    expect(() => fromHex('zz')).toThrow()
  })

  it('round-trips bits', () => {
    const bytes = new Uint8Array([0b10110010, 0xff, 0x00])
    expect(bitsToBytes(bytesToBits(bytes))).toEqual(bytes)
  })

  it('produces order-independent canonical JSON', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, 2], c: 'x' } })).toBe(canonicalJson({ a: { c: 'x', d: [1, 2] }, b: 1 }))
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}')
    expect(() => canonicalJson({ a: Number.NaN })).toThrow()
  })
})

describe('hashing', () => {
  it('changes when a single pixel changes', async () => {
    const data = new Uint8ClampedArray(4 * 4 * 4).fill(128)
    const a = await hashPixels({ width: 4, height: 4, data })
    data[17] = 129
    const b = await hashPixels({ width: 4, height: 4, data })
    expect(a).toHaveLength(43)
    expect(a).not.toBe(b)
  })

  it('binds dimensions into the hash', async () => {
    const data = new Uint8ClampedArray(16 * 4)
    expect(await hashPixels({ width: 4, height: 4, data })).not.toBe(await hashPixels({ width: 8, height: 2, data }))
  })
})

describe('signing', () => {
  beforeEach(() => resetSigningIdentityCache())

  it('creates a stable, non-extractable identity', async () => {
    const store = createMemoryKeyStore()
    const first = await getSigningIdentity(store)
    resetSigningIdentityCache()
    const second = await getSigningIdentity(store)
    expect(second.fingerprint).toBe(first.fingerprint)
    expect(first.privateKey.extractable).toBe(false)
    expect(Object.keys(first.publicKeyJwk).sort()).toEqual(['crv', 'kty', 'x', 'y'])
  })

  it('verifies genuine payloads and rejects altered ones', async () => {
    const identity = await getSigningIdentity(createMemoryKeyStore())
    const payload = { id: 'abc', n: 1 }
    const signature = await signPayload(payload, identity.privateKey)
    expect(await verifyPayload({ n: 1, id: 'abc' }, signature, identity.publicKeyJwk)).toBe(true)
    expect(await verifyPayload({ id: 'abc', n: 2 }, signature, identity.publicKeyJwk)).toBe(false)
    expect(await verifyPayload(payload, 'not-a-signature', identity.publicKeyJwk)).toBe(false)
  })
})
