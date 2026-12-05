import type { DetectorOptions, DetectorSnapshot, VideoFeatures } from '@/lib/detect/types'

/** Messages from the page to the detector worker. */
export type DetectorRequest =
  | { type: 'start'; options: DetectorOptions }
  | { type: 'video'; features: VideoFeatures }
  | { type: 'audio'; t: number; samples: Float32Array; sampleRate: number }
  | { type: 'stop' }

/** Messages from the detector worker to the page. */
export type DetectorResponse = { type: 'snapshot'; snapshot: DetectorSnapshot } | { type: 'error'; message: string }

/** How often the worker publishes a fused snapshot. */
export const SNAPSHOT_INTERVAL_MS = 66
