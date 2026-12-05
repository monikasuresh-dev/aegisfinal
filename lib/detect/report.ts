import { adviseOnCall, type CallContext } from './advice'
import { formatClock } from './timeline'
import { FACE_REGION_LABELS, type DetectorSnapshot, type SignalId, type SourceKind } from './types'

export interface IncidentReport {
  generatedAt: string
  source: SourceKind
  callContext: CallContext
  recommendedActions: string[]
  sessionStartedAt: string
  durationMs: number
  peakRisk: number
  suspiciousSeconds: number
  segments: {
    from: string
    to: string
    startMs: number
    endMs: number
    peakRisk: number
    signals: string[]
    regions: string[]
  }[]
  finalSignals: { id: SignalId; label: string; suspicion: number; confidence: number; detail: string }[]
}

const round = (value: number, digits = 3) => Number(value.toFixed(digits))

/** Summarises a session into a shareable record of exactly when and where the detector raised suspicion. */
export function buildIncidentReport(
  snapshot: DetectorSnapshot,
  source: SourceKind,
  sessionStartedAt: Date,
  callContext: CallContext = 'stranger',
  now = new Date(),
): IncidentReport {
  const labelOf = new Map(snapshot.signals.map((s) => [s.id, s.label]))
  const peakRisk = snapshot.history.reduce((peak, sample) => Math.max(peak, sample.risk), snapshot.risk)
  const suspiciousMs = snapshot.segments.reduce((total, s) => total + Math.max(0, s.endMs - s.startMs), 0)

  return {
    generatedAt: now.toISOString(),
    source,
    callContext,
    recommendedActions: adviseOnCall(snapshot, callContext).steps,
    sessionStartedAt: sessionStartedAt.toISOString(),
    durationMs: Math.max(0, Math.round(snapshot.t)),
    peakRisk: Math.round(peakRisk),
    suspiciousSeconds: round(suspiciousMs / 1000, 1),
    segments: snapshot.segments.map((segment) => ({
      from: formatClock(segment.startMs),
      to: formatClock(segment.endMs),
      startMs: Math.round(segment.startMs),
      endMs: Math.round(segment.endMs),
      peakRisk: Math.round(segment.peakRisk),
      signals: segment.signals.map((id) => labelOf.get(id) ?? id),
      regions: segment.regions.map((region) => FACE_REGION_LABELS[region]),
    })),
    finalSignals: snapshot.signals.map(({ id, label, suspicion, confidence, detail }) => ({
      id,
      label,
      suspicion: round(suspicion),
      confidence: round(confidence),
      detail,
    })),
  }
}
