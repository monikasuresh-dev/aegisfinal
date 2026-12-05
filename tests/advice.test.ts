import { describe, expect, it } from 'vitest'
import { FUSION } from '@/lib/config'
import { adviseOnCall, CALL_CONTEXTS, firedSignals, type CallContext } from '@/lib/detect/advice'
import { buildIncidentReport } from '@/lib/detect/report'
import type { DetectorSnapshot, SignalReading } from '@/lib/detect/types'

function signal(overrides: Partial<SignalReading>): SignalReading {
  return {
    id: 'boundary',
    label: 'Face-edge blending',
    modality: 'video',
    suspicion: 0,
    confidence: 1,
    detail: '',
    regions: ['jawline'],
    ...overrides,
  }
}

function snapshot(overrides: Partial<DetectorSnapshot>): DetectorSnapshot {
  return {
    t: 5000,
    risk: 10,
    status: 'monitoring',
    alert: false,
    confidence: 0.9,
    signals: [],
    regions: {},
    segments: [],
    history: [],
    faceVisible: true,
    voiceActive: true,
    ...overrides,
  }
}

const faceSwap = signal({ id: 'boundary', modality: 'video', suspicion: 0.9 })
const clonedVoice = signal({ id: 'voiceProsody', label: 'Voice micro-variation', modality: 'audio', suspicion: 0.9, regions: [] })

describe('call advisor', () => {
  it('waits when nothing has been analysed', () => {
    expect(adviseOnCall(null, 'family').level).toBe('idle')
    expect(adviseOnCall(snapshot({ status: 'waiting' }), 'family').level).toBe('idle')
  })

  it('coaches the user to improve evidence while calibrating', () => {
    const advice = adviseOnCall(snapshot({ status: 'calibrating', faceVisible: false, voiceActive: false, confidence: 0.2 }), 'work')
    expect(advice.level).toBe('improve')
    expect(advice.steps.join(' ')).toMatch(/face the camera/)
    expect(advice.steps.join(' ')).toMatch(/speech/)
    expect(advice.basis).toContain(`${Math.round(FUSION.minConfidence * 100)}%`)
  })

  it('reports clear when risk is low and nothing fired', () => {
    expect(adviseOnCall(snapshot({ risk: 5 }), 'stranger').level).toBe('clear')
  })

  it('cautions when risk is in the hysteresis band', () => {
    expect(adviseOnCall(snapshot({ risk: FUSION.alertOff + 1 }), 'family').level).toBe('caution')
  })

  it.each<[CallContext, RegExp]>([
    ['family', /money|gift cards/i],
    ['work', /payments|bank details/i],
    ['stranger', /end the call/i],
    ['media', /share or forward/i],
  ])('tailors the first danger step to the %s context', (context, pattern) => {
    const advice = adviseOnCall(snapshot({ alert: true, status: 'alert', risk: 90, signals: [faceSwap, clonedVoice] }), context)
    expect(advice.level).toBe('danger')
    expect(advice.steps[0]).toMatch(pattern)
  })

  it('adds a face challenge when only video evidence fired', () => {
    const advice = adviseOnCall(snapshot({ alert: true, status: 'alert', risk: 85, signals: [faceSwap] }), 'work')
    expect(advice.steps.join(' ')).toMatch(/turn their head/)
    expect(advice.basis).toMatch(/the face/)
  })

  it('adds a voice challenge when only audio evidence fired', () => {
    const advice = adviseOnCall(snapshot({ alert: true, status: 'alert', risk: 85, signals: [clonedVoice] }), 'family')
    expect(advice.steps.join(' ')).toMatch(/switch on video|unusual phrase/)
    expect(advice.basis).toMatch(/the voice/)
  })

  it('ignores suspicious signals that have no confidence behind them', () => {
    const weak = signal({ suspicion: 1, confidence: 0.1 })
    expect(firedSignals([weak])).toHaveLength(0)
    expect(adviseOnCall(snapshot({ risk: 5, signals: [weak] }), 'family').level).toBe('clear')
  })

  it('ranks fired signals by weighted strength', () => {
    const medium = signal({ id: 'skin', suspicion: 0.6 })
    expect(firedSignals([medium, faceSwap]).map((s) => s.id)).toEqual(['boundary', 'skin'])
  })

  it('records the context and recommended actions in the incident report', () => {
    const alerting = snapshot({ alert: true, status: 'alert', risk: 90, signals: [faceSwap] })
    const report = buildIncidentReport(alerting, 'tab', new Date(0), 'work', new Date(1000))
    expect(report.callContext).toBe('work')
    expect(report.recommendedActions).toEqual(adviseOnCall(alerting, 'work').steps)
  })

  it('offers every context in the picker', () => {
    expect(CALL_CONTEXTS.map((c) => c.id)).toEqual(['family', 'work', 'stranger', 'media'])
  })
})
