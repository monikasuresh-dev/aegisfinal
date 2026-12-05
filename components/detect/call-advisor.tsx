'use client'

import { CheckCircle2, Info, ShieldAlert, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { adviseOnCall, CALL_CONTEXTS, type AdviceLevel, type CallContext } from '@/lib/detect/advice'
import type { DetectorSnapshot } from '@/lib/detect/types'
import { TONE_BORDER, TONE_TEXT, type Tone } from '@/lib/ui/presentation'
import { cn } from '@/lib/utils'

const LEVEL_STYLE: Record<AdviceLevel, { tone: Tone; icon: LucideIcon }> = {
  idle: { tone: 'neutral', icon: Info },
  improve: { tone: 'neutral', icon: Info },
  clear: { tone: 'safe', icon: CheckCircle2 },
  caution: { tone: 'warn', icon: TriangleAlert },
  danger: { tone: 'danger', icon: ShieldAlert },
}

interface CallAdvisorProps {
  snapshot: DetectorSnapshot | null
  context: CallContext
  onContextChange: (context: CallContext) => void
}

/** Turns the detector state plus "who is calling" into concrete next steps. */
export function CallAdvisor({ snapshot, context, onContextChange }: CallAdvisorProps) {
  const advice = useMemo(() => adviseOnCall(snapshot, context), [snapshot, context])
  const { tone, icon: Icon } = LEVEL_STYLE[advice.level]

  return (
    <section aria-labelledby="advisor-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <h2 id="advisor-heading" className="font-semibold">
        What to do now
      </h2>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm text-muted-foreground">Who do they claim to be?</legend>
        <div className="grid grid-cols-1 gap-2">
          {CALL_CONTEXTS.map((option) => (
            <label
              key={option.id}
              className={cn(
                'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
                context === option.id ? 'border-primary bg-accent' : 'hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name="call-context"
                value={option.id}
                checked={context === option.id}
                onChange={() => onContextChange(option.id)}
                className="mt-1 accent-primary"
              />
              <span className="flex flex-col">
                <span className="font-medium">{option.label}</span>
                <span className="text-xs text-muted-foreground">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div aria-live="polite" aria-atomic="true" className={cn('flex flex-col gap-2 rounded-lg border-2 p-3', TONE_BORDER[tone])}>
        <p className={cn('flex items-center gap-2 font-semibold', TONE_TEXT[tone])}>
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          <span className="text-foreground">{advice.headline}</span>
        </p>
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm leading-relaxed">
          {advice.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="text-xs leading-relaxed text-muted-foreground">{advice.basis}</p>
      </div>
    </section>
  )
}
