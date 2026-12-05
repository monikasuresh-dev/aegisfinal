import { TONE_TEXT, type Tone } from '@/lib/ui/presentation'
import { cn } from '@/lib/utils'

interface StatProps {
  label: string
  value: string
  hint?: string
  tone?: Tone
}

/** A labelled measurement. Rendered as a description-list group so the label/value pairing is announced. */
export function Stat({ label, value, hint, tone }: StatProps) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('font-mono text-xl font-semibold tabular-nums', tone && TONE_TEXT[tone])}>{value}</dd>
      {hint && <dd className="text-xs leading-relaxed text-muted-foreground">{hint}</dd>}
    </div>
  )
}

export function StatGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <dl className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', className)}>{children}</dl>
}
