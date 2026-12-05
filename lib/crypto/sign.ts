import { canonicalJson, fromBase64Url, toBase64Url, utf8Encode } from './encoding'
import { importPublicJwk, type PublicJwk } from './keys'

const SIGN_ALGORITHM: EcdsaParams = { name: 'ECDSA', hash: 'SHA-256' }

/** Signs the canonical JSON form of `payload` with ECDSA P-256 / SHA-256. */
export async function signPayload(payload: unknown, privateKey: CryptoKey): Promise<string> {
  const signature = await crypto.subtle.sign(SIGN_ALGORITHM, privateKey, utf8Encode(canonicalJson(payload)))
  return toBase64Url(new Uint8Array(signature))
}

/** Never throws: malformed keys or signatures simply fail verification. */
export async function verifyPayload(payload: unknown, signature: string, publicKey: PublicJwk): Promise<boolean> {
  try {
    const key = await importPublicJwk(publicKey)
    return await crypto.subtle.verify(SIGN_ALGORITHM, key, fromBase64Url(signature), utf8Encode(canonicalJson(payload)))
  } catch {
    return false
  }
}
