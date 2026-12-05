import { AlertTriangle } from 'lucide-react'

const READINGS = [
  { label: 'Skin pulse', value: 82 },
  { label: 'Face edge blending', value: 91 },
  { label: 'Lip–voice sync', value: 64 },
  { label: 'Voice spectrum', value: 77 },
] as const

/** A static picture of what an Aegis alert looks like, built from the same parts as the real detector. */
export function AlertPreview() {
  return (
    <figure className="flex flex-col gap-3">
      <div aria-hidden="true" className="flex flex-col overflow-hidden rounded-xl border-2 border-danger bg-card shadow-sm">
        <div className="flex items-center gap-2 bg-danger px-4 py-3 text-danger-foreground">
          <AlertTriangle className="size-5 shrink-0" />
          <span className="font-semibold">Possible deepfake</span>
          <span className="ml-auto font-mono text-sm tabular-nums">00:47–00:53</span>
        </div>
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted-foreground">Risk score</span>
            <span className="font-mono text-4xl font-semibold text-danger tabular-nums">
              86<span className="text-base text-muted-foreground">/100</span>
            </span>
          </div>
          <ul className="flex flex-col gap-3">
            {READINGS.map(({ label, value }) => (
              <li key={label} className="flex flex-col gap-1">
                <div className="flex justify-between text-sm">
                  <span>{label}</span>
                  <span className="font-mono text-muted-foreground tabular-nums">{value}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div className={value >= 70 ? 'h-full bg-danger' : 'h-full bg-warn'} style={{ width: `${value}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">
            Flagged: <span className="font-medium">Jawline, Left cheek</span>
          </p>
        </div>
      </div>
      <figcaption className="text-sm leading-relaxed text-muted-foreground">
        An example alert: the exact seconds, the evidence behind the score and where on the face the swap shows.
      </figcaption>
    </figure>
  )
}
