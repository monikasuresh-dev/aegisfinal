/** Shared types for the live fake-media detector. All times are milliseconds since session start. */

export type FaceRegion = 'forehead' | 'eyes' | 'leftCheek' | 'rightCheek' | 'mouth' | 'jawline'

export const FACE_REGION_LABELS: Record<FaceRegion, string> = {
  forehead: 'Forehead / hairline',
  eyes: 'Eyes',
  leftCheek: 'Left cheek',
  rightCheek: 'Right cheek',
  mouth: 'Mouth',
  jawline: 'Jawline',
}

export type SignalId = 'pulse' | 'blink' | 'boundary' | 'skin' | 'lipSync' | 'voiceProsody' | 'voiceBandwidth'

export type Modality = 'video' | 'audio'

export interface SignalReading {
  id: SignalId
  label: string
  modality: Modality
  /** 0 = looks natural, 1 = strongly suggests synthetic media. */
  suspicion: number
  /** 0 = no usable evidence yet, 1 = fully trusted measurement. */
  confidence: number
  /** Plain-language explanation of the current measurement. */
  detail: string
  regions: readonly FaceRegion[]
}

export interface Point {
  x: number
  y: number
}

/** Normalised (0–1) rectangle in the analysed frame. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export type Rgb = readonly [number, number, number]

/** Per-frame measurements extracted from the face. `null` means "not measurable this frame". */
export interface VideoFeatures {
  t: number
  faceFound: boolean
  /** Mean skin colour of forehead + cheeks (rPPG input). */
  skinRgb: Rgb | null
  /** Mean eye aspect ratio of both eyes. */
  eyeAspect: number | null
  /** Inner-lip gap divided by mouth width. */
  mouthOpen: number | null
  /** Texture energy just inside vs. just outside the face outline (upper and lower half). */
  boundaryUpper: number | null
  boundaryLower: number | null
  /** Perceptual colour difference between cheeks and forehead. */
  skinDeltaE: number | null
}

export interface AudioFeatures {
  t: number
  rms: number
  voiced: boolean
  pitchHz: number | null
  jitterPct: number | null
  shimmerPct: number | null
  /** Energy above the high-frequency cutoff relative to the speech band, in dB. */
  highBandDb: number | null
  sampleRate: number
}

export type DetectorStatus = 'waiting' | 'calibrating' | 'monitoring' | 'alert'

export interface TimelineSegment {
  startMs: number
  endMs: number
  peakRisk: number
  signals: SignalId[]
  regions: FaceRegion[]
}

export interface RiskSample {
  t: number
  risk: number
}

export interface DetectorSnapshot {
  t: number
  /** Smoothed risk 0–100. */
  risk: number
  status: DetectorStatus
  alert: boolean
  /** Overall evidence confidence 0–1. */
  confidence: number
  signals: SignalReading[]
  /** Suspicion (0–1) per highlighted face region. */
  regions: Partial<Record<FaceRegion, number>>
  segments: TimelineSegment[]
  history: RiskSample[]
  faceVisible: boolean
  voiceActive: boolean
}

export type SourceKind = 'camera' | 'tab' | 'file'

export interface DetectorOptions {
  /** False when audio may come from someone other than the analysed face (e.g. a shared call tab). */
  audioMatchesFace: boolean
  /** False when the channel itself band-limits audio (call codecs), which makes bandwidth evidence weak. */
  bandwidthReliable: boolean
}

export function detectorOptionsFor(source: SourceKind): DetectorOptions {
  return {
    audioMatchesFace: source !== 'tab',
    bandwidthReliable: source !== 'tab',
  }
}
