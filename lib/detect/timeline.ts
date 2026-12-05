import { TIMELINE } from '@/lib/config'
import type { FaceRegion, RiskSample, SignalId, TimelineSegment } from './types'

interface OpenSegment extends TimelineSegment {
  lastAboveMs: number
}

const HISTORY_INTERVAL_MS = 200

/**
 * Turns the risk stream into a list of suspicious segments: samples above the
 * threshold are grouped, gaps shorter than `mergeGapMs` are bridged, and
 * blips shorter than `minSegmentMs` are discarded.
 */
export class SuspicionTimeline {
  private closed: TimelineSegment[] = []
  private open: OpenSegment | null = null
  private samples: RiskSample[] = []

  record(t: number, risk: number, signals: readonly SignalId[], regions: readonly FaceRegion[]) {
    this.recordHistory(t, risk)
    if (risk >= TIMELINE.suspiciousThreshold) {
      if (this.open && t - this.open.lastAboveMs <= TIMELINE.mergeGapMs) {
        this.open.endMs = t
        this.open.lastAboveMs = t
        this.open.peakRisk = Math.max(this.open.peakRisk, risk)
        this.open.signals = union(this.open.signals, signals)
        this.open.regions = union(this.open.regions, regions)
      } else {
        this.closeOpen()
        this.open = { startMs: t, endMs: t, lastAboveMs: t, peakRisk: risk, signals: [...signals], regions: [...regions] }
      }
    } else if (this.open && t - this.open.lastAboveMs > TIMELINE.mergeGapMs) {
      this.closeOpen()
    }
  }

  segments(): TimelineSegment[] {
    const current = this.open && this.open.endMs - this.open.startMs >= TIMELINE.minSegmentMs ? [strip(this.open)] : []
    return [...this.closed, ...current]
  }

  history(): RiskSample[] {
    return this.samples
  }

  reset() {
    this.closed = []
    this.open = null
    this.samples = []
  }

  private closeOpen() {
    if (this.open && this.open.endMs - this.open.startMs >= TIMELINE.minSegmentMs) this.closed.push(strip(this.open))
    this.open = null
  }

  private recordHistory(t: number, risk: number) {
    const last = this.samples.at(-1)
    if (last && t - last.t < HISTORY_INTERVAL_MS) return
    this.samples.push({ t, risk })
    const cutoff = t - TIMELINE.bufferSeconds * 1000
    if (this.samples[0].t < cutoff) this.samples = this.samples.filter((s) => s.t >= cutoff)
  }
}

function union<T>(a: readonly T[], b: readonly T[]): T[] {
  return Array.from(new Set([...a, ...b]))
}

function strip({ startMs, endMs, peakRisk, signals, regions }: OpenSegment): TimelineSegment {
  return { startMs, endMs, peakRisk, signals: [...signals], regions: [...regions] }
}

/** "m:ss" for a session-relative time in ms. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
