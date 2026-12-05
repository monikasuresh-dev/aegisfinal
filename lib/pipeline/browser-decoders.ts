import { decodeAudioFile, decodeImageFile } from '@/lib/media/browser'
import type { VerifyDecoders } from './verify'

/** Full-resolution, colour-exact decoders so verification hashes the exact stored samples. */
export const browserDecoders: VerifyDecoders = {
  decodeImage: async (bytes) => (await decodeImageFile(new Blob([bytes]), { maxSide: Number.POSITIVE_INFINITY, exact: true })).image,
  decodeAudio: (bytes) => decodeAudioFile(new Blob([bytes])),
}
