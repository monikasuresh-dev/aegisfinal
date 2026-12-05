'use client'

import { Camera, Film, MonitorUp, type LucideIcon } from 'lucide-react'
import { FileDrop } from '@/components/file-drop'
import type { SourceKind } from '@/lib/detect/types'
import { ACCEPT_ATTR } from '@/lib/media/validate'

interface SourcePickerProps {
  onStart: (kind: SourceKind, file?: File) => void
}

interface SourceOption {
  kind: Exclude<SourceKind, 'file'>
  label: string
  hint: string
  icon: LucideIcon
}

const OPTIONS: SourceOption[] = [
  { kind: 'camera', label: 'Use my camera', hint: 'Test yourself, then try the simulated attack.', icon: Camera },
  {
    kind: 'tab',
    label: 'Watch a call tab',
    hint: 'Share the Meet, Zoom or Teams tab and tick “share tab audio”.',
    icon: MonitorUp,
  },
]

export function SourcePicker({ onStart }: SourcePickerProps) {
  return (
    <section aria-labelledby="source-heading" className="flex flex-col gap-4">
      <h2 id="source-heading" className="text-lg font-semibold">
        Choose what to watch
      </h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {OPTIONS.map(({ kind, label, hint, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            onClick={() => onStart(kind)}
            className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-card px-6 py-8 text-center transition-colors hover:border-primary hover:bg-accent focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Icon className="size-6 text-primary" aria-hidden="true" />
            <span className="font-medium">{label}</span>
            <span className="text-sm text-muted-foreground">{hint}</span>
          </button>
        ))}
        <FileDrop
          id="detect-video"
          label="Analyse a video file"
          hint="MP4, WebM or MOV up to 200 MB."
          accept={ACCEPT_ATTR.video}
          icon={Film}
          onFile={(file) => onStart('file', file)}
        />
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Frames and audio are analysed in this tab and discarded immediately. Nothing is recorded or uploaded.
      </p>
    </section>
  )
}
