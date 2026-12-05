import { canonicalJson, toBase64Url, utf8Encode } from './encoding'
import { sha256 } from './hash'

export const KEY_ALGORITHM: EcKeyGenParams = { name: 'ECDSA', namedCurve: 'P-256' }

/** Minimal public JWK. Extra members (`ext`, `key_ops`) are stripped for stable fingerprints. */
export interface PublicJwk {
  kty: 'EC'
  crv: 'P-256'
  x: string
  y: string
}

export interface SigningIdentity {
  privateKey: CryptoKey
  publicKeyJwk: PublicJwk
  fingerprint: string
}

/** Storage seam so key handling is testable without a browser. */
export interface KeyStore {
  load(): Promise<CryptoKeyPair | null>
  save(pair: CryptoKeyPair): Promise<void>
}

export function createMemoryKeyStore(): KeyStore {
  let stored: CryptoKeyPair | null = null
  return {
    load: async () => stored,
    save: async (pair) => {
      stored = pair
    },
  }
}

const DB_NAME = 'aegis-keys'
const STORE = 'keys'
const KEY_ID = 'signing-v1'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB unavailable'))
  })
}

/**
 * Persists the CryptoKeyPair object itself (structured clone). The private key
 * is generated non-extractable, so its bytes can never be read by scripts.
 */
export function createIndexedDbKeyStore(): KeyStore {
  const run = async <T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await openDb()
    try {
      return await new Promise<T>((resolve, reject) => {
        const request = op(db.transaction(STORE, mode).objectStore(STORE))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
      })
    } finally {
      db.close()
    }
  }
  return {
    load: async () => ((await run('readonly', (s) => s.get(KEY_ID))) as CryptoKeyPair | undefined) ?? null,
    save: async (pair) => {
      await run('readwrite', (s) => s.put(pair, KEY_ID))
    },
  }
}

export async function exportPublicJwk(publicKey: CryptoKey): Promise<PublicJwk> {
  const jwk = await crypto.subtle.exportKey('jwk', publicKey)
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) throw new Error('Unexpected key type')
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }
}

export async function importPublicJwk(jwk: PublicJwk): Promise<CryptoKey> {
  return crypto.subtle.importKey('jwk', { ...jwk }, KEY_ALGORITHM, false, ['verify'])
}

/** Short, human-comparable identifier of a public key (first 96 bits of SHA-256). */
export async function publicKeyFingerprint(jwk: PublicJwk): Promise<string> {
  const digest = await sha256(utf8Encode(canonicalJson(jwk)))
  return toBase64Url(digest.subarray(0, 12))
}

let cachedIdentity: Promise<SigningIdentity> | null = null

/** Loads this device's signing key, generating it on first use. */
export function getSigningIdentity(store: KeyStore = createIndexedDbKeyStore()): Promise<SigningIdentity> {
  cachedIdentity ??= (async () => {
    let pair = await store.load()
    if (!pair) {
      pair = await crypto.subtle.generateKey(KEY_ALGORITHM, false, ['sign', 'verify'])
      await store.save(pair)
    }
    const publicKeyJwk = await exportPublicJwk(pair.publicKey)
    return { privateKey: pair.privateKey, publicKeyJwk, fingerprint: await publicKeyFingerprint(publicKeyJwk) }
  })().catch((error: unknown) => {
    cachedIdentity = null
    throw error
  })
  return cachedIdentity
}

/** Test helper: forget the memoised identity. */
export function resetSigningIdentityCache() {
  cachedIdentity = null
}
