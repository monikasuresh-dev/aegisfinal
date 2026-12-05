'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { DetectorSnapshot } from '@/lib/detect/types'

/** Measures how long the detector took to alert after a simulated attack was switched on. */
export function useAlertLatency(snapshot: DetectorSnapshot | null) {
  const injectedAtRef = useRef<number | null>(null)
  const [latencyMs, setLatencyMs] = useState<number | null>(null)

  const markInjected = useCallback((elapsedMs: number) => {
    injectedAtRef.current ??= elapsedMs
    setLatencyMs(null)
  }, [])

  const clearInjection = useCallback(() => {
    injectedAtRef.current = null
  }, [])

  const resetLatency = useCallback(() => setLatencyMs(null), [])

  useEffect(() => {
    const injectedAt = injectedAtRef.current
    if (snapshot?.alert && injectedAt !== null && latencyMs === null) {
      setLatencyMs(Math.max(0, snapshot.t - injectedAt))
    }
  }, [snapshot, latencyMs])

  return { latencyMs, markInjected, clearInjection, resetLatency }
}
