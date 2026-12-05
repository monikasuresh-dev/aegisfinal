'use client'

import { useState } from 'react'
import { ImageIcon, Loader2, RotateCcw } from 'lucide-react'
import { FileDrop } from '@/components/file-drop'
import { InlineMessage } from '@/components/inline-message'
import { PixelCanvas } from '@/components/pixel-canvas'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { IMAGE_SHIELD } from '@/lib/config'
import { ACCEPT_ATTR } from '@/lib/media/validate'
import { ImageShieldResult } from './image-shield-result'
import { ImageShieldSettings, type ImageShieldSettingsValue } from './image-shield-settings'
import { useImageShield, type ImageShieldStage } from './use-image-shield'

const STAGE_LABEL: Partial<Record<ImageShieldStage, string>> = {
  decoding: 'Opening image…',
  'loading-model': 'Loading on-device vision model…',
  cloaking: 'Optimising invisible cloak…',
  signing: 'Embedding watermark, signing and self-verifying…',
}

export function ImageShieldPanel() {
  const shield = useImageShield()
  const [settings, setSettings] = useState<ImageShieldSettingsValue>({ epsilon: IMAGE_SHIELD.defaultEpsilon, useModel: true })
  const progressValue = shield.progress ? Math.round((shield.progress.iteration / shield.progress.total) * 100) : null
  const stageLabel = shield.busy ? STAGE_LABEL[shield.stage] : undefined

  return (
    <div className="flex flex-col gap-6">
      {!shield.source ? (
        <FileDrop
          id="shield-image"
          label="Choose a photo to protect"
          hint="PNG, JPEG or WebP, up to 20 MB. Processed entirely on this device."
          accept={ACCEPT_ATTR.image}
          icon={ImageIcon}
          onFile={shield.loadFile}
          disabled={shield.busy}
        />
      ) : (
        <div className="flex flex-col gap-5 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{shield.source.name}</span>
              <span className="text-sm text-muted-foreground">
                {shield.source.image.width} × {shield.source.image.height} px
                {shield.source.downscaled && ' (downscaled for processing)'}
              </span>
            </div>
            <Button variant="outline" onClick={shield.reset} disabled={shield.busy && shield.stage !== 'cloaking'}>
              <RotateCcw aria-hidden="true" />
              Choose another
            </Button>
          </div>

          {!shield.outcome && <PixelCanvas image={shield.source.image} label="Selected photo" className="max-h-96" />}

          <ImageShieldSettings value={settings} onChange={setSettings} disabled={shield.busy} />

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => shield.run(settings)} disabled={shield.busy} className="min-h-11">
              {shield.busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {shield.outcome ? 'Shield again' : 'Shield photo'}
            </Button>
            {shield.stage === 'cloaking' && (
              <Button variant="ghost" onClick={shield.cancel} className="min-h-11">
                Cancel
              </Button>
            )}
          </div>

          <div aria-live="polite" className="flex flex-col gap-2">
            {stageLabel && <span className="text-sm text-muted-foreground">{stageLabel}</span>}
            {stageLabel && shield.stage === 'cloaking' && progressValue !== null && (
              <Progress value={progressValue} aria-label="Cloak optimisation progress" />
            )}
          </div>
        </div>
      )}

      {shield.error && <InlineMessage tone="error">{shield.error}</InlineMessage>}

      {shield.outcome && shield.source && <ImageShieldResult outcome={shield.outcome} fileName={shield.source.name} />}
    </div>
  )
}
