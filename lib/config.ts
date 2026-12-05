/**
 * Central, tunable constants. Every threshold used by the shield and detector
 * lives here so behaviour can be audited and calibrated in one place.
 */

export const TOOL_ID = 'Aegis Shield/1.0'

/** Local, self-hosted assets: no third-party network requests at runtime. */
export const ASSETS = {
  wasmBase: '/mediapipe',
  faceLandmarkerModel: '/models/face_landmarker.task',
  imageEmbedderModel: '/models/mobilenet_v3_small.tflite',
} as const

export const LIMITS = {
  maxImageBytes: 20 * 1024 * 1024,
  maxAudioBytes: 25 * 1024 * 1024,
  maxVideoBytes: 200 * 1024 * 1024,
  /** Images larger than this on the long side are downscaled before shielding. */
  maxImageSide: 2048,
  minImageSide: 64,
  maxAudioSeconds: 120,
  minAudioSeconds: 0.5,
} as const

export const IMAGE_SHIELD = {
  defaultEpsilon: 4,
  minEpsilon: 2,
  maxEpsilon: 8,
  /** SPSA optimisation iterations against the image embedder. */
  iterations: 12,
  spsaStep: 0.6,
  spsaLearningRate: 0.5,
  /** Side of the low-dimensional perturbation grid optimised by SPSA. */
  spsaGrid: 24,
  /** Long side of the working copy the optimiser evaluates. */
  workingSide: 224,
  targetCosine: 0.5,
  minPsnr: 38,
  /** Low/high zig-zag indices of the DCT band used for the initial perturbation. */
  noiseBand: [3, 12] as const,
  /** Padding around the face landmarks, as a fraction of the face size. */
  faceMargin: 0.2,
  /** Side the face crop is resized to before embedding. */
  faceCropSide: 160,
  /** Perturbation strength away from the face, relative to on the face. */
  backgroundGain: 0.5,
  /** Width of the smooth ramp between face and background, in face sizes. */
  faceFeather: 0.35,
} as const

export const IMAGE_WATERMARK = {
  payloadBits: 64,
  repetition: 3,
  /** Zig-zag indices (mid-band) of the 8x8 DCT coefficients carrying chips. */
  coefficientBand: [10, 20] as const,
  strength: 3,
  /** Fraction of payload bits whose three repetitions must agree. Random content agrees ~25%. */
  minAgreement: 0.8,
  /** Mean |z| of per-chip-group correlation. Unmarked content averages ~0.8. */
  minMeanZ: 1.5,
} as const

export const AUDIO_SHIELD = {
  sampleRate: 48_000,
  fftSize: 1024,
  hop: 256,
  maskingOffsetDb: -18,
  injectBelowMaskDb: -3,
  focusBandHz: [2_000, 7_000] as const,
  targetSnrDb: 30,
  /** Bark bands overlapping this range get an optimised gain (speaker timbre lives here). */
  steerBandHz: [1_000, 8_000] as const,
  steerRangeDb: [-12, 18] as const,
  /** SPSA iterations against the speaker-feature proxy. */
  iterations: 8,
  spsaStepDb: 5,
  spsaLearningRateDb: 4,
  /** The optimiser evaluates a centred excerpt of at most this length. */
  workingSeconds: 4,
} as const

/** Log-mel statistics-pooled speaker embedding (the input representation of speaker encoders). */
export const SPEAKER_FEATURES = {
  fftSize: 1024,
  hopSeconds: 0.01,
  bands: 40,
  /** Cepstral coefficients c1…cN pooled into the embedding. */
  cepstra: 19,
  lowHz: 60,
  highHz: 8_000,
  /** Frames more than ~30 dB (6.9 nepers) below the loudest frame are treated as silence. */
  voicedRangeNepers: 6.9,
} as const

export const AUDIO_WATERMARK = {
  delay0: 50,
  delay1: 75,
  decay: 0.3,
  /** 64 bits x 0.125 s = one full payload every 8 s, repeated for longer clips. */
  segmentSeconds: 0.125,
  payloadBits: 64,
  /** Cross-fade between bit segments to avoid audible clicks. */
  transitionSeconds: 0.01,
  /** Mean cepstral peak z-score above which an echo watermark is considered present. */
  minPeakZ: 3,
} as const

export const DETECTOR = {
  targetFps: 15,
  analysisWidth: 192,
  audioTickMs: 50,
  analyserFftSize: 2048,
  calibrationMs: 3_000,
  rppgWindowSec: 6,
  rppgBandHz: [0.7, 4] as const,
  rppgMinSnrDb: 2,
  blinkWindowSec: 20,
  minBlinksPerMinute: 4,
  earBlinkThreshold: 0.21,
  boundaryRatioRange: [0.55, 1.8] as const,
  skinDeltaEMax: 12,
  lipSyncMinCorrelation: 0.2,
  lipSyncMaxLagMs: 200,
  pitchJitterMinPct: 0.3,
  shimmerMinPct: 1.5,
  hfCutoffHz: 8_000,
} as const

export const FUSION = {
  videoWeight: 0.6,
  audioWeight: 0.4,
  /** Logistic steepness and bias for risk = 100 * sigmoid(k * (s - bias)). */
  steepness: 9,
  bias: 0.45,
  emaAlpha: 0.35,
  alertOn: 70,
  alertOnHoldMs: 300,
  alertOff: 50,
  alertOffHoldMs: 1_500,
  minConfidence: 0.35,
} as const

export const TIMELINE = {
  suspiciousThreshold: 60,
  mergeGapMs: 800,
  minSegmentMs: 300,
  bufferSeconds: 600,
} as const
