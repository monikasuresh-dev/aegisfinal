import { describe, expect, it } from 'vitest'
import { FUSION, TIMELINE } from '@/lib/config'
import { analyzeAudioFrame } from '@/lib/detect/audio-features'
import { placeLabel } from '@/lib/detect/capture'
import { DetectorEngine } from '@/lib/detect/engine'
import { AlertLatch, flaggedRegions, fuseSignals, riskFromScore, Smoother } from '@/lib/detect/fusion'
import { DetectorSession } from '@/lib/detect/session'
import { synthesizeClonedVoice } from '@/lib/detect/simulator'
import { formatClock, SuspicionTimeline } from '@/lib/detect/timeline'
import { detectorOptionsFor, type AudioFeatures, type SignalReading, type VideoFeatures } from '@/lib/detect/types'
import { mulberry32 } from '@/lib/dsp/prng'

const SAMPLE_RATE = 48_000
const FRAME = 2048

function reading(overrides: Partial<SignalReading>): SignalReading {
  return {
    id: 'boundary',
    label: 'test',
    modality: 'video',
    suspicion: 0,
    confidence: 1,
    detail: '',
    regions: ['jawline'],
    ...overrides,
  }
}

/** Human-like voice: per-cycle pitch jitter, amplitude shimmer and full-band harmonics. */
function naturalVoice(seconds: number, seed = 3): Float32Array {
  const random = mulberry32(seed)
  const out = new Float32Array(Math.round(seconds * SAMPLE_RATE))
  let i = 0
  while (i < out.length) {
    const f0 = 130 * (1 + (random() - 0.5) * 0.03)
    const amplitude = 0.2 * (1 + (random() - 0.5) * 0.2)
    const period = Math.round(SAMPLE_RATE / f0)
    const harmonics = Math.floor(16_000 / f0)
    for (let k = 0; k < period && i < out.length; k++, i++) {
      const phase = (2 * Math.PI * k) / period
      let s = 0
      for (let h = 1; h <= harmonics; h++) s += Math.sin(h * phase) / h
      out[i] = amplitude * s + (random() - 0.5) * 0.004
    }
  }
  return out
}

function frames(signal: Float32Array, startMs = 0): AudioFeatures[] {
  const result: AudioFeatures[] = []
  for (let offset = 0; offset + FRAME <= signal.length; offset += FRAME) {
    result.push(analyzeAudioFrame(signal.slice(offset, offset + FRAME), SAMPLE_RATE, startMs + (offset / SAMPLE_RATE) * 1000))
  }
  return result
}

/** Genuine face: visible ~72 bpm pulse, regular blinks, crisp face edge, consistent skin. */
function genuineVideo(t: number, random: () => number): VideoFeatures {
  const pulse = Math.sin(2 * Math.PI * 1.2 * (t / 1000))
  const blinking = t % 3_500 < 150
  return {
    t,
    faceFound: true,
    skinRgb: [150 + pulse * 1.2 + random() * 0.4, 110 + pulse * 2.5 + random() * 0.4, 95 + pulse * 0.8 + random() * 0.4],
    eyeAspect: blinking ? 0.12 : 0.3 + random() * 0.01,
    mouthOpen: 0.05 + random() * 0.01,
    boundaryUpper: 1 + random() * 0.1,
    boundaryLower: 1 + random() * 0.1,
    skinDeltaE: 3 + random(),
  }
}

/** Swapped face: no pulse, frozen eyes, blurred lower boundary and mismatched skin. */
function swappedVideo(t: number, random: () => number): VideoFeatures {
  return {
    t,
    faceFound: true,
    skinRgb: [150 + random() * 0.4, 110 + random() * 0.4, 95 + random() * 0.4],
    eyeAspect: 0.3,
    mouthOpen: 0.05,
    boundaryUpper: 1 + random() * 0.1,
    boundaryLower: 0.3 + random() * 0.05,
    skinDeltaE: 22 + random(),
  }
}

function runEngine(makeFrame: (t: number, random: () => number) => VideoFeatures, seconds: number) {
  const engine = new DetectorEngine(detectorOptionsFor('camera'))
  const random = mulberry32(11)
  let snapshot = engine.evaluate(0)
  const alerts: boolean[] = []
  for (let t = 66; t <= seconds * 1000; t += 66) {
    engine.pushVideo(makeFrame(t, random))
    snapshot = engine.evaluate(t)
    if (t > 12_000) alerts.push(snapshot.alert)
  }
  return { snapshot, alerts }
}

describe('fusion', () => {
  it('maps fused score to a monotonic 0–100 risk', () => {
    expect(riskFromScore(0)).toBeLessThan(10)
    expect(riskFromScore(FUSION.bias)).toBeCloseTo(50, 5)
    expect(riskFromScore(1)).toBeGreaterThan(90)
    expect(riskFromScore(0.6)).toBeGreaterThan(riskFromScore(0.4))
  })

  it('ignores signals without evidence and returns zero confidence when nothing is measured', () => {
    expect(fuseSignals([reading({ confidence: 0, suspicion: 1 })])).toEqual({ score: 0, confidence: 0 })
  })

  it('does not let one strong tell be averaged away by many clean signals', () => {
    const clean = ['skin', 'blink', 'pulse', 'lipSync'].map((id) => reading({ id: id as SignalReading['id'], suspicion: 0 }))
    const onlyClean = fuseSignals(clean).score
    const withTell = fuseSignals([...clean, reading({ id: 'boundary', suspicion: 1 })]).score
    expect(withTell - onlyClean).toBeGreaterThan(0.4)
  })

  it('reports only confidently flagged regions', () => {
    const regions = flaggedRegions([
      reading({ suspicion: 0.9, regions: ['jawline'] }),
      reading({ suspicion: 0.9, confidence: 0.1, regions: ['eyes'] }),
      reading({ suspicion: 0.2, regions: ['mouth'] }),
    ])
    expect(regions).toEqual({ jawline: 0.9 })
  })

  it('smooths risk with an exponential moving average', () => {
    const smoother = new Smoother(0.5)
    expect(smoother.next(100)).toBe(100)
    expect(smoother.next(0)).toBe(50)
    smoother.reset()
    expect(smoother.next(20)).toBe(20)
  })
})

describe('alert hysteresis', () => {
  it('requires a sustained high risk to fire and a sustained low risk to clear', () => {
    const latch = new AlertLatch()
    expect(latch.update(90, 0, true)).toBe(false)
    expect(latch.update(90, FUSION.alertOnHoldMs - 1, true)).toBe(false)
    expect(latch.update(90, FUSION.alertOnHoldMs, true)).toBe(true)
    const t = FUSION.alertOnHoldMs + 100
    expect(latch.update((FUSION.alertOn + FUSION.alertOff) / 2, t, true)).toBe(true)
    expect(latch.update(0, t + 100, true)).toBe(true)
    expect(latch.update(0, t + 100 + FUSION.alertOffHoldMs, true)).toBe(false)
  })

  it('never fires without enough confidence and resets a broken streak', () => {
    const latch = new AlertLatch()
    expect(latch.update(99, 0, false)).toBe(false)
    expect(latch.update(99, 10_000, false)).toBe(false)
    latch.update(99, 0, true)
    latch.update(10, FUSION.alertOnHoldMs / 2, true)
    expect(latch.update(99, FUSION.alertOnHoldMs, true)).toBe(false)
  })
})

describe('suspicion timeline', () => {
  it('merges short gaps, drops blips and keeps peaks, signals and regions', () => {
    const timeline = new SuspicionTimeline()
    const high = TIMELINE.suspiciousThreshold + 10
    timeline.record(0, high, ['pulse'], ['forehead'])
    timeline.record(50, 10, [], [])
    for (let t = 1_000; t <= 3_000; t += 100) timeline.record(t, t === 2_000 ? 95 : high, ['boundary'], ['jawline'])
    timeline.record(3_000 + TIMELINE.mergeGapMs / 2, 10, [], [])
    timeline.record(3_000 + TIMELINE.mergeGapMs / 2 + 100, high, ['skin'], ['leftCheek'])
    for (let t = 10_000; t < 10_000 + TIMELINE.mergeGapMs * 3; t += 200) timeline.record(t, 10, [], [])
    const segments = timeline.segments()
    expect(segments).toHaveLength(1)
    expect(segments[0].startMs).toBe(1_000)
    expect(segments[0].peakRisk).toBe(95)
    expect(segments[0].signals).toEqual(['boundary', 'skin'])
    expect(segments[0].regions).toEqual(['jawline', 'leftCheek'])
    expect(timeline.history().length).toBeGreaterThan(10)
  })

  it('formats clock times', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65_400)).toBe('1:05')
    expect(formatClock(-5)).toBe('0:00')
  })
})

describe('voice analysis', () => {
  it('measures natural perturbation and full bandwidth on a human-like voice', () => {
    const voiced = frames(naturalVoice(1.5)).filter((f) => f.voiced)
    expect(voiced.length).toBeGreaterThan(20)
    const pitch = voiced.map((f) => f.pitchHz ?? 0).sort((a, b) => a - b)[voiced.length >> 1]
    expect(pitch).toBeGreaterThan(115)
    expect(pitch).toBeLessThan(145)
    const jitter = voiced.map((f) => f.jitterPct ?? 0).sort((a, b) => a - b)[voiced.length >> 1]
    expect(jitter).toBeGreaterThan(0.3)
  })

  it('treats silence as unvoiced', () => {
    const silent = analyzeAudioFrame(new Float32Array(FRAME), SAMPLE_RATE, 0)
    expect(silent.voiced).toBe(false)
    expect(silent.pitchHz).toBeNull()
  })

  it('scores the simulated voice clone as more suspicious than a natural voice', () => {
    const score = (signal: Float32Array) => {
      const engine = new DetectorEngine(detectorOptionsFor('file'))
      const audio = frames(signal)
      audio.forEach((f) => engine.pushAudio(f))
      const now = audio.at(-1)!.t
      return engine.signals(now).filter((s) => s.modality === 'audio')
    }
    const natural = score(naturalVoice(4))
    const cloned = score(synthesizeClonedVoice(4, SAMPLE_RATE))
    const total = (signals: SignalReading[]) => signals.reduce((sum, s) => sum + s.suspicion * s.confidence, 0)
    expect(total(cloned)).toBeGreaterThan(total(natural) + 0.5)
    expect(cloned.find((s) => s.id === 'voiceBandwidth')!.suspicion).toBeGreaterThan(0.5)
  })

  it('discounts bandwidth evidence on band-limited call audio', () => {
    const engine = new DetectorEngine(detectorOptionsFor('tab'))
    const audio = frames(synthesizeClonedVoice(3, SAMPLE_RATE))
    audio.forEach((f) => engine.pushAudio(f))
    const bandwidth = engine.signals(audio.at(-1)!.t).find((s) => s.id === 'voiceBandwidth')!
    expect(bandwidth.confidence).toBeLessThan(0.3)
  })
})

describe('detector engine', () => {
  it('waits for input before reporting', () => {
    const engine = new DetectorEngine(detectorOptionsFor('camera'))
    expect(engine.evaluate(0).status).toBe('waiting')
  })

  it('keeps a genuine face below the alert threshold with no false alarms', () => {
    const { snapshot, alerts } = runEngine(genuineVideo, 25)
    expect(snapshot.faceVisible).toBe(true)
    expect(snapshot.status).toBe('monitoring')
    expect(snapshot.risk).toBeLessThan(FUSION.alertOn)
    expect(alerts.every((a) => !a)).toBe(true)
  })

  it('raises a sustained alert on a swapped face and points at the right regions', () => {
    const { snapshot, alerts } = runEngine(swappedVideo, 25)
    expect(snapshot.alert).toBe(true)
    expect(snapshot.status).toBe('alert')
    expect(snapshot.risk).toBeGreaterThan(FUSION.alertOn)
    expect(alerts.filter(Boolean).length / alerts.length).toBeGreaterThan(0.8)
    expect(Object.keys(snapshot.regions)).toEqual(expect.arrayContaining(['jawline']))
    expect(snapshot.segments.length).toBeGreaterThan(0)
  })

  it('resets cleanly', () => {
    const engine = new DetectorEngine(detectorOptionsFor('camera'))
    const random = mulberry32(1)
    for (let t = 66; t < 5_000; t += 66) engine.pushVideo(swappedVideo(t, random))
    engine.evaluate(5_000)
    engine.reset()
    const snapshot = engine.evaluate(5_000)
    expect(snapshot.status).toBe('waiting')
    expect(snapshot.segments).toEqual([])
  })
})

describe('detector session', () => {
  it('only snapshots after start and data, and stops on request', () => {
    const session = new DetectorSession()
    expect(session.snapshot()).toBeNull()
    session.handle({ type: 'start', options: detectorOptionsFor('camera') })
    expect(session.snapshot()).toBeNull()
    session.handle({ type: 'audio', t: 100, samples: naturalVoice(0.05), sampleRate: SAMPLE_RATE })
    expect(session.snapshot()?.voiceActive).toBe(true)
    session.handle({ type: 'stop' })
    expect(session.snapshot()).toBeNull()
  })
})

describe('region label placement', () => {
  const canvas = { width: 640, height: 480 }
  const size = { width: 80, height: 20 }
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

  it('places a label above its box when there is room', () => {
    const tag = placeLabel({ x: 100, y: 100, width: 60, height: 20 }, size, canvas, [])
    expect(tag.y + tag.height).toBeLessThanOrEqual(100)
  })

  it('never lets labels of neighbouring regions overlap', () => {
    const boxes = [
      { x: 200, y: 120, width: 70, height: 20 },
      { x: 190, y: 150, width: 110, height: 20 },
      { x: 180, y: 185, width: 40, height: 20 },
      { x: 260, y: 185, width: 40, height: 20 },
    ]
    const placed: ReturnType<typeof placeLabel>[] = []
    for (const box of boxes) placed.push(placeLabel(box, size, canvas, placed))
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) expect(overlaps(placed[i], placed[j])).toBe(false)
  })

  it('keeps labels inside the canvas', () => {
    const tag = placeLabel({ x: 620, y: 2, width: 15, height: 10 }, size, canvas, [])
    expect(tag.x + tag.width).toBeLessThanOrEqual(canvas.width)
    expect(tag.y).toBeGreaterThanOrEqual(0)
  })
})
