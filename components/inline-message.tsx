import { AlertTriangle, Info } from 'lucide-react'
import { cn } from '@/lib/utils'

interface InlineMessageProps {
  tone?: 'error' | 'info'
  children: React.ReactNode
  className?: string
}

/** Errors are announced assertively; informational notes politely. */
export function InlineMessage({ tone = 'info', children, className }: InlineMessageProps) {
  const Icon = tone === 'error' ? AlertTriangle : Info
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2 text-sm leading-relaxed',
        tone === 'error' ? 'border-danger text-danger' : 'border-border text-muted-foreground',
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  )
}
