import { DETECTOR, FUSION, TIMELINE } from '@/lib/config'
import { ExplainerSection, type ExplainerItem } from './explainer-section'

const ITEMS: ExplainerItem[] = [
  {
    title: 'Blood-flow pulse',
    body: (
      <>
        Real skin flushes faintly with each heartbeat. Over a {DETECTOR.rppgWindowSec} s window the green channel of the forehead
        and cheeks should show a peak between {DETECTOR.rppgBandHz[0] * 60} and {DETECTOR.rppgBandHz[1] * 60} beats per minute at
        least {DETECTOR.rppgMinSnrDb} dB above the noise. Face-swaps usually wash it out.
      </>
    ),
  },
  {
    title: 'Natural blinking',
    body: (
      <>
        Eye openness is tracked from landmarks; a blink is a dip below {DETECTOR.earBlinkThreshold}. Fewer than{' '}
        {DETECTOR.minBlinksPerMinute} blinks a minute over {DETECTOR.blinkWindowSec} s, or eyes that never move, is suspicious.
      </>
    ),
  },
  {
    title: 'Face edge blending',
    body: (
      <>
        A pasted face is blended at its border. The ratio of edge sharpness just inside and just outside the jawline should sit
        between {DETECTOR.boundaryRatioRange[0]} and {DETECTOR.boundaryRatioRange[1]}; a soft seam falls outside it.
      </>
    ),
  },
  {
    title: 'Skin tone consistency',
    body: (
      <>
        The cheeks are compared with the neck in CIELAB colour space. A colour difference above ΔE {DETECTOR.skinDeltaEMax} means
        the face was rendered under different light from the body.
      </>
    ),
  },
  {
    title: 'Lip sync',
    body: (
      <>
        Mouth opening is correlated with voice loudness at lags up to ±{DETECTOR.lipSyncMaxLagMs} ms. Real speech correlates above{' '}
        {DETECTOR.lipSyncMinCorrelation}; a dubbed or cloned voice does not.
      </>
    ),
  },
  {
    title: 'Voice micro-variation and bandwidth',
    body: (
      <>
        Human voices wobble: pitch jitter above {DETECTOR.pitchJitterMinPct}% and loudness shimmer above {DETECTOR.shimmerMinPct}%.
        Many cloning vocoders are smoother than that and carry little energy above {DETECTOR.hfCutoffHz / 1000} kHz. The bandwidth
        check is skipped for call audio, which is already band-limited.
      </>
    ),
  },
  {
    title: 'Fusing the evidence',
    body: (
      <>
        Each signal reports how suspicious it is and how confident it is. Face signals carry {FUSION.videoWeight * 100}% of the
        weight and voice {FUSION.audioWeight * 100}%, scaled by confidence, so a signal still gathering evidence barely counts.
        Nothing alerts below {FUSION.minConfidence * 100}% overall evidence.
      </>
    ),
  },
  {
    title: 'Alerting and the timeline',
    body: (
      <>
        An alert fires when risk holds above {FUSION.alertOn} for {FUSION.alertOnHoldMs} ms, and clears only after{' '}
        {FUSION.alertOffHoldMs / 1000} s below {FUSION.alertOff}, so it does not flicker. Any stretch above{' '}
        {TIMELINE.suspiciousThreshold} is logged with its start, end, signals and face regions.
      </>
    ),
  },
]

export function DetectExplainer() {
  return (
    <ExplainerSection
      id="detect"
      title="Detect: during a call"
      intro={`Frames are analysed at ${DETECTOR.targetFps} per second, ${DETECTOR.analysisWidth} pixels wide, with a ${DETECTOR.calibrationMs / 1000} s calibration at the start. A face mesh locates 478 landmarks; seven physiological and acoustic checks then look for what synthesis gets wrong.`}
      items={ITEMS}
    />
  )
}
