// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useAlertLatency } from '@/components/detect/use-alert-latency'
import type { DetectorSnapshot } from '@/lib/detect/types'

function snapshot(t: number, alert: boolean): DetectorSnapshot {
  return {
    t,
    risk: alert ? 90 : 10,
    status: alert ? 'alert' : 'monitoring',
    alert,
    confidence: 1,
    signals: [],
    regions: {},
    segments: [],
    history: [],
    faceVisible: true,
    voiceActive: false,
  }
}

describe('useAlertLatency', () => {
  it('measures the time from injection to the first alert', () => {
    const { result, rerender } = renderHook(({ snap }) => useAlertLatency(snap), {
      initialProps: { snap: snapshot(1000, false) },
    })
    act(() => result.current.markInjected(2000))
    rerender({ snap: snapshot(2600, true) })
    expect(result.current.latencyMs).toBe(600)
    rerender({ snap: snapshot(4000, true) })
    expect(result.current.latencyMs).toBe(600)
  })

  it('ignores alerts when no attack was injected', () => {
    const { result } = renderHook(() => useAlertLatency(snapshot(3000, true)))
    expect(result.current.latencyMs).toBeNull()
  })

  it('keeps the first injection time when a second attack is added', () => {
    const { result, rerender } = renderHook(({ snap }) => useAlertLatency(snap), {
      initialProps: { snap: snapshot(0, false) },
    })
    act(() => result.current.markInjected(1000))
    act(() => result.current.markInjected(1500))
    rerender({ snap: snapshot(1800, true) })
    expect(result.current.latencyMs).toBe(800)
  })

  it('stops measuring once the injection is cleared', () => {
    const { result, rerender } = renderHook(({ snap }) => useAlertLatency(snap), {
      initialProps: { snap: snapshot(0, false) },
    })
    act(() => result.current.markInjected(1000))
    act(() => result.current.clearInjection())
    rerender({ snap: snapshot(1500, true) })
    expect(result.current.latencyMs).toBeNull()
  })
})
