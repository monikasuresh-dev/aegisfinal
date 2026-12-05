import { AlertTriangle } from 'lucide-react'
import { FUSION } from '@/lib/config'
import type { DetectorSnapshot, DetectorStatus } from '@/lib/detect/types'
import { formatPercent, formatSeconds, riskTone, STATUS_LABEL, TONE_SURFACE, TONE_TEXT, type Tone } from '@/lib/ui/presentation'
import { cn } from '@/lib/utils'
import type { DetectorPhase } from './use-live-detector'

const STATUS_TONE: Record<DetectorStatus, Tone> = {
  waiting: 'neutral',
  calibrating: 'neutral',
  monitoring: 'safe',
  alert: 'danger',
}

interface RiskPanelProps {
  snapshot: DetectorSnapshot | null
  phase: DetectorPhase
  alertLatencyMs: number | null
}

export function RiskPanel({ snapshot, phase, alertLatencyMs }: RiskPanelProps) {
  const status: DetectorStatus = snapshot?.status ?? 'waiting'
  const risk = Math.round(snapshot?.risk ?? 0)
  const confident = status === 'monitoring' || status === 'alert'
  const tone = snapshot && confident ? riskTone(risk) : 'neutral'
  const statusText = phase === 'starting' ? 'Starting…' : STATUS_LABEL[status]

  return (
    <section aria-labelledby="risk-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <h2 id="risk-heading" className="sr-only">
        Deepfake risk
      </h2>

      {snapshot?.alert ? (
        <div role="alert" className="flex items-start gap-2 rounded-lg bg-danger p-3 text-danger-foreground">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold">Possible deepfake detected</span>
            <span className="text-sm leading-relaxed">
              Do not share codes, money or personal details. Ask a question only the real person could answer.
            </span>
          </div>
        </div>
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm font-medium">
          <span className={cn('size-2.5 rounded-full', TONE_SURFACE[STATUS_TONE[status]])} aria-hidden="true" />
          {statusText}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <span id="risk-label" className="text-sm text-muted-foreground">
            Risk score
          </span>
          <span className={cn('font-mono text-4xl font-semibold tabular-nums', TONE_TEXT[tone])}>
            {risk}
            <span className="text-base text-muted-foreground">/100</span>
          </span>
        </div>
        <div
          role="meter"
          aria-labelledby="risk-label"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={risk}
          className="relative h-3 overflow-hidden rounded-full bg-secondary"
        >
          <div className={cn('h-full transition-[width] duration-150', TONE_SURFACE[tone])} style={{ width: `${risk}%` }} />
          <span
            className="absolute inset-y-0 w-0.5 bg-foreground/60"
            style={{ left: `${FUSION.alertOn}%` }}
            aria-hidden="true"
            title="Alert threshold"
          />
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {status === 'calibrating' &&
            `Provisional until evidence reaches ${Math.round(FUSION.minConfidence * 100)}%. `}
          Alerts when risk stays above {FUSION.alertOn} for {FUSION.alertOnHoldMs} ms, and clears below {FUSION.alertOff}.
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Evidence</dt>
          <dd className="font-mono font-medium tabular-nums">{formatPercent(snapshot?.confidence ?? 0)}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Face</dt>
          <dd className="font-medium">{snapshot?.faceVisible ? 'Tracked' : 'None'}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Voice</dt>
          <dd className="font-medium">{snapshot?.voiceActive ? 'Speaking' : 'Quiet'}</dd>
        </div>
      </dl>

      {alertLatencyMs !== null && (
        <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">
          Alert raised <span className="font-mono font-semibold tabular-nums">{formatSeconds(alertLatencyMs)}</span> after the
          simulated attack started.
        </p>
      )}
    </section>
  )
}
