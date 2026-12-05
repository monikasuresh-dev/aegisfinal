import { publicKeyFingerprint } from '@/lib/crypto/keys'
import { browserDecoders } from './browser-decoders'
import { verifyMediaBytes, type FileVerification, type VerifyOptions } from './verify'

export interface Inspection {
  result: FileVerification
  signerFingerprint: string | null
}

/** Verifies bytes with the browser decoders and resolves the signer's key fingerprint for display. */
export async function inspectMedia(bytes: Uint8Array<ArrayBuffer>, options?: VerifyOptions): Promise<Inspection> {
  const result = await verifyMediaBytes(bytes, browserDecoders, options)
  const signerFingerprint = result.manifest ? await publicKeyFingerprint(result.manifest.publicKey) : null
  return { result, signerFingerprint }
}
