import { z } from 'zod'
import { TOOL_ID } from '@/lib/config'
import { toHex, utf8Encode } from '@/lib/crypto/encoding'
import { sha256 } from '@/lib/crypto/hash'
import type { SigningIdentity } from '@/lib/crypto/keys'
import { signPayload, verifyPayload } from '@/lib/crypto/sign'

const base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/)
const MAX_MANIFEST_CHARS = 8_192

export const PublicJwkSchema = z
  .object({ kty: z.literal('EC'), crv: z.literal('P-256'), x: base64Url.length(43), y: base64Url.length(43) })
  .strict()

export const ManifestSchema = z
  .object({
    v: z.literal(1),
    id: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
    kind: z.enum(['image', 'audio', 'video']),
    createdAt: z
      .string()
      .max(40)
      .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid timestamp'),
    tool: z.string().min(1).max(64),
    contentHash: base64Url.length(43),
    watermarkId: z.string().regex(/^[0-9a-f]{16}$/),
    cloak: z
      .object({
        method: z.enum([
          'face-targeted-spsa',
          'jnd-spsa-embedding',
          'speaker-spsa-masked-noise',
          'psychoacoustic-band-noise',
          'signature-only',
        ]),
        epsilon: z.number().min(0).max(64),
        iterations: z.number().int().min(0).max(1_000),
      })
      .strict(),
    media: z
      .object({
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        sampleRate: z.number().int().positive().optional(),
        durationSec: z.number().nonnegative().optional(),
        bytes: z.number().int().positive().optional(),
      })
      .strict(),
    publicKey: PublicJwkSchema,
    signature: base64Url.max(200),
  })
  .strict()

export type Manifest = z.infer<typeof ManifestSchema>
export type UnsignedManifest = Omit<Manifest, 'signature'>
export type ManifestInput = Pick<Manifest, 'kind' | 'contentHash' | 'cloak' | 'media'> & { id?: string }

/** 64-bit watermark payload, derived from the manifest id (hex). */
export async function watermarkIdFor(manifestId: string): Promise<string> {
  return toHex((await sha256(utf8Encode(manifestId))).subarray(0, 8))
}

export async function createSignedManifest(input: ManifestInput, identity: SigningIdentity): Promise<Manifest> {
  const id = input.id ?? crypto.randomUUID()
  const unsigned: UnsignedManifest = {
    v: 1,
    id,
    kind: input.kind,
    createdAt: new Date().toISOString(),
    tool: TOOL_ID,
    contentHash: input.contentHash,
    watermarkId: await watermarkIdFor(id),
    cloak: input.cloak,
    media: input.media,
    publicKey: identity.publicKeyJwk,
  }
  return { ...unsigned, signature: await signPayload(unsigned, identity.privateKey) }
}

export type ParseResult = { ok: true; manifest: Manifest } | { ok: false; error: string }

/** Safely parses untrusted manifest text: size-capped, JSON-guarded and schema-validated. */
export function parseManifest(text: string): ParseResult {
  if (text.length > MAX_MANIFEST_CHARS) return { ok: false, error: 'Manifest is too large' }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Manifest is not valid JSON' }
  }
  const result = ManifestSchema.safeParse(raw)
  if (!result.success) {
    const issue = result.error.issues[0]
    return { ok: false, error: `Manifest field "${issue?.path.join('.') || 'root'}" is invalid` }
  }
  return { ok: true, manifest: result.data }
}

export async function verifyManifestSignature(manifest: Manifest): Promise<boolean> {
  const { signature, ...unsigned } = manifest
  const watermarkMatches = (await watermarkIdFor(manifest.id)) === manifest.watermarkId
  return watermarkMatches && verifyPayload(unsigned, signature, manifest.publicKey)
}

export function serializeManifest(manifest: Manifest): string {
  return JSON.stringify(manifest)
}
