import { FUSION, TIMELINE } from '@/lib/config'
import { formatClock } from '@/lib/detect/timeline'
import { FACE_REGION_LABELS, type DetectorSnapshot } from '@/lib/detect/types'

const WINDOW_MS = 60_000
const WIDTH = 600
const HEIGHT = 120

/** Risk over the most recent minute, with suspicious stretches shaded and listed as exact time ranges. */
export function SuspicionTimeline({ snapshot }: { snapshot: DetectorSnapshot }) {
  const end = Math.max(snapshot.t, WINDOW_MS)
  const start = end - WINDOW_MS
  const x = (t: number) => ((t - start) / WINDOW_MS) * WIDTH
  const y = (risk: number) => HEIGHT - (risk / 100) * HEIGHT

  const visible = snapshot.history.filter((sample) => sample.t >= start)
  const points = visible.map((sample) => `${x(sample.t).toFixed(1)},${y(sample.risk).toFixed(1)}`).join(' ')
  const labelOf = new Map(snapshot.signals.map((s) => [s.id, s.label]))
  const segments = [...snapshot.segments].reverse()
  const count = snapshot.segments.length

  return (
    <section aria-labelledby="timeline-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="timeline-heading" className="text-lg font-semibold">
          Suspicious moments
        </h2>
        <span className="text-sm text-muted-foreground">
          {count === 0 ? 'None so far' : `${count} ${count === 1 ? 'stretch' : 'stretches'} flagged`}
        </span>
      </div>

      <figure className="flex flex-col gap-1">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Risk over the last minute. Currently ${Math.round(snapshot.risk)} out of 100. ${count} suspicious stretches listed below.`}
          className="h-28 w-full overflow-visible"
        >
          {snapshot.segments.map((segment) => {
            const from = Math.max(start, segment.startMs)
            if (segment.endMs < start) return null
            return (
              <rect
                key={segment.startMs}
                x={x(from)}
                y={0}
                width={Math.max(2, x(segment.endMs) - x(from))}
                height={HEIGHT}
                className="fill-danger/15"
              />
            )
          })}
          <line
            x1={0}
            x2={WIDTH}
            y1={y(FUSION.alertOn)}
            y2={y(FUSION.alertOn)}
            className="stroke-danger"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
          <line x1={0} x2={WIDTH} y1={HEIGHT} y2={HEIGHT} className="stroke-border" vectorEffect="non-scaling-stroke" />
          {points && (
            <polyline
              points={points}
              fill="none"
              className="stroke-primary"
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        <figcaption className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
          <span>{formatClock(start)}</span>
          <span>Dashed line: alert threshold ({FUSION.alertOn})</span>
          <span>{formatClock(end)}</span>
        </figcaption>
      </figure>

      {segments.length > 0 ? (
        <ol className="flex flex-col divide-y" aria-label="Suspicious stretches, newest first">
          {segments.map((segment) => (
            <li key={segment.startMs} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-6">
              <span className="w-32 shrink-0 font-mono text-sm font-semibold tabular-nums">
                {formatClock(segment.startMs)}–{formatClock(segment.endMs)}
              </span>
              <span className="w-24 shrink-0 text-sm">
                Peak <span className="font-mono font-semibold text-danger tabular-nums">{Math.round(segment.peakRisk)}</span>
              </span>
              <span className="text-sm leading-relaxed text-muted-foreground">
                {segment.signals.map((id) => labelOf.get(id) ?? id).join(', ') || 'Combined signals'}
                {segment.regions.length > 0 && (
                  <>
                    {' · '}
                    <span className="text-foreground">{segment.regions.map((r) => FACE_REGION_LABELS[r]).join(', ')}</span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Any stretch where risk stays above {TIMELINE.suspiciousThreshold} for at least {TIMELINE.minSegmentMs} ms will be listed
          here with its exact time range, the signals that fired and the face regions involved.
        </p>
      )}
    </section>
  )
}
