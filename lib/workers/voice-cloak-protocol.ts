import type { VoiceCloakProgress, VoiceCloakResult } from '@/lib/shield/audio-cloak'

export interface VoiceCloakRequest {
  samples: Float32Array
  sampleRate: number
  /** Optional PRNG seed for reproducible output. */
  seed?: number
}

export type VoiceCloakResponse =
  | { type: 'progress'; progress: VoiceCloakProgress }
  | { type: 'done'; result: VoiceCloakResult }
  | { type: 'error'; message: string }
