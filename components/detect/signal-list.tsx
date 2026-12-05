import { Mic, ScanFace } from 'lucide-react'
import type { Modality, SignalReading } from '@/lib/detect/types'
import { formatPercent, suspicionTone, TONE_SURFACE, TONE_TEXT } from '@/lib/ui/presentation'
import { cn } from '@/lib/utils'

const GROUPS: { modality: Modality; title: string; icon: typeof Mic }[] = [
  { modality: 'video', title: 'Face signals', icon: ScanFace },
  { modality: 'audio', title: 'Voice signals', icon: Mic },
]

const LOW_EVIDENCE = 0.3

function verdictFor(signal: SignalReading): string {
  if (signal.confidence < LOW_EVIDENCE) return 'Gathering evidence'
  if (signal.suspicion >= 0.7) return 'Suspicious'
  if (signal.suspicion >= 0.5) return 'Unusual'
  return 'Looks natural'
}

export function SignalList({ signals }: { signals: readonly SignalReading[] }) {
  return (
    <section aria-labelledby="signals-heading" className="flex flex-col gap-4">
      <h2 id="signals-heading" className="text-lg font-semibold">
        What the detector is measuring
      </h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {GROUPS.map(({ modality, title, icon: Icon }) => (
          <div key={modality} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Icon className="size-4 text-primary" aria-hidden="true" />
              {title}
            </h3>
            <ul className="flex flex-col gap-4">
              {signals
                .filter((s) => s.modality === modality)
                .map((signal) => {
                  const tone = suspicionTone(signal.suspicion, signal.confidence)
                  const level = Math.round(signal.suspicion * 100)
                  return (
                    <li key={signal.id} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-medium">{signal.label}</span>
                        <span className={cn('text-xs font-medium', TONE_TEXT[tone])}>{verdictFor(signal)}</span>
                      </div>
                      <div
                        role="meter"
                        aria-label={`${signal.label} suspicion`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={level}
                        aria-valuetext={`${level} out of 100, ${formatPercent(signal.confidence)} evidence`}
                        className="h-1.5 overflow-hidden rounded-full bg-secondary"
                      >
                        <div
                          className={cn('h-full transition-[width] duration-200', TONE_SURFACE[tone])}
                          style={{ width: `${level}%`, opacity: 0.35 + 0.65 * signal.confidence }}
                        />
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">{signal.detail}</p>
                    </li>
                  )
                })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
