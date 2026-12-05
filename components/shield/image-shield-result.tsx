'use client'

import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { InlineMessage } from '@/components/inline-message'
import { PixelCanvas } from '@/components/pixel-canvas'
import { VerdictCard } from '@/components/provenance/verdict-card'
import { Stat, StatGrid } from '@/components/stat'
import { Button } from '@/components/ui/button'
import { IMAGE_SHIELD } from '@/lib/config'
import { downloadBytes, safeBaseName } from '@/lib/media/browser'
import { amplifiedDifference } from '@/lib/shield/image-cloak'
import { formatDb, formatPercent } from '@/lib/ui/presentation'
import { cn } from '@/lib/utils'
import type { ImageShieldOutcome } from './use-image-shield'

type View = 'original' | 'protected' | 'difference'

const VIEW_LABEL: Record<View, string> = {
  original: 'Original',
  protected: 'Protected',
  difference: 'Difference ×20',
}

function CompareViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <div role="group" aria-label="Compare views" className="flex w-fit flex-wrap gap-1 rounded-lg bg-secondary p-1">
      {(Object.keys(VIEW_LABEL) as View[]).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={view === option}
          onClick={() => onChange(option)}
          className={cn(
            'min-h-10 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors',
            view === option && 'bg-background text-foreground shadow-sm',
          )}
        >
          {VIEW_LABEL[option]}
        </button>
      ))}
    </div>
  )
}

function QualityStats({ outcome }: { outcome: ImageShieldOutcome }) {
  const { result } = outcome
  const embeddingShift = result.embeddingCosine === null ? null : 1 - result.embeddingCosine
  return (
    <StatGrid className="lg:grid-cols-4">
      <Stat
        label="Peak signal-to-noise"
        value={formatDb(result.quality.psnr)}
        hint={`Above ${IMAGE_SHIELD.minPsnr} dB looks identical to people.`}
        tone={result.quality.psnr >= IMAGE_SHIELD.minPsnr ? 'safe' : 'warn'}
      />
      <Stat label="Structural similarity" value={result.quality.ssim.toFixed(3)} hint="1.000 means structurally identical." />
      <Stat
        label={result.face ? 'Face identity shift' : 'AI view shift'}
        value={embeddingShift === null ? 'Not measured' : formatPercent(embeddingShift)}
        hint={
          embeddingShift === null
            ? 'Model-free cloak was used.'
            : result.face
              ? 'How far the model’s reading of the face moved — what a face-swapper copies.'
              : 'No face found, so the whole photo was protected.'
        }
        tone={result.face && embeddingShift !== null ? 'safe' : undefined}
      />
      <Stat
        label="Watermark"
        value={result.watermarked ? 'Embedded' : 'Skipped'}
        hint={result.watermarked ? `ID ${result.manifest.watermarkId}` : 'Image too small to carry the watermark.'}
        tone={result.watermarked ? 'safe' : 'warn'}
      />
    </StatGrid>
  )
}

/** Before/after comparison, quality numbers, download and the self-verification of the output file. */
export function ImageShieldResult({ outcome, fileName }: { outcome: ImageShieldOutcome; fileName: string }) {
  const [view, setView] = useState<View>('protected')
  const { result, selfCheck } = outcome
  const difference = useMemo(() => amplifiedDifference(result.original, result.protectedImage), [result])
  const shown = { original: result.original, protected: result.protectedImage, difference }[view]

  return (
    <section aria-labelledby="image-result-heading" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="image-result-heading" className="text-xl font-semibold">
          Protected photo
        </h2>
        <Button
          className="min-h-11"
          onClick={() => downloadBytes(result.file, `${safeBaseName(fileName)}-aegis.png`, 'image/png')}
        >
          <Download aria-hidden="true" />
          Download protected PNG
        </Button>
      </div>

      <CompareViewToggle view={view} onChange={setView} />
      <PixelCanvas image={shown} label={`${VIEW_LABEL[view]} view of ${fileName}`} className="max-h-[28rem]" />
      {view === 'difference' && (
        <p className="text-sm text-muted-foreground">
          The protective layer magnified twenty times. At normal strength it is below what the eye can see.
        </p>
      )}

      {outcome.modelRequested && !outcome.modelUsed && (
        <InlineMessage>The vision model could not load on this device, so the model-free cloak was used instead.</InlineMessage>
      )}

      <QualityStats outcome={outcome} />

      <VerdictCard
        result={selfCheck.result}
        signerFingerprint={selfCheck.signerFingerprint}
        headingLevel="h3"
        title="Self-check of the downloaded file"
      />
    </section>
  )
}
