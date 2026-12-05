'use client'

import Link from 'next/link'
import { Download, Film, Loader2, RotateCcw } from 'lucide-react'
import { FileDrop } from '@/components/file-drop'
import { InlineMessage } from '@/components/inline-message'
import { VerdictCard } from '@/components/provenance/verdict-card'
import { Stat, StatGrid } from '@/components/stat'
import { Button } from '@/components/ui/button'
import { LIMITS } from '@/lib/config'
import { downloadBytes, safeBaseName } from '@/lib/media/browser'
import { ACCEPT_ATTR } from '@/lib/media/validate'
import { useVideoShield } from './use-video-shield'

const MAX_VIDEO_MB = Math.round(LIMITS.maxVideoBytes / 1024 / 1024)

export function VideoShieldPanel() {
  const shield = useVideoShield()
  const { outcome } = shield

  return (
    <div className="flex flex-col gap-6">
      {!outcome ? (
        <div className="flex flex-col gap-4">
          <FileDrop
            id="shield-video"
            label="Choose a video to sign"
            hint={`MP4, WebM or MOV up to ${MAX_VIDEO_MB} MB. Processed entirely on this device.`}
            accept={ACCEPT_ATTR.video}
            icon={Film}
            onFile={shield.sign}
            disabled={shield.busy}
          />
          <p className="text-sm leading-relaxed text-muted-foreground">
            Re-encoding a video in the browser would lower its quality, so Aegis leaves your file untouched and issues a signed stamp
            for its exact bytes. Publish the <code className="font-mono text-foreground">.aegis.json</code> stamp next to the video;
            anyone can then prove it is yours and unedited on the{' '}
            <Link href="/verify" className="font-medium text-primary underline underline-offset-4">
              Verify page
            </Link>
            . To stop face-swaps of you, shield the photos you post as profile pictures in the Photo tab.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{outcome.name}</span>
              <span className="text-sm text-muted-foreground">Signed. The video file itself was not changed.</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={shield.reset}>
                <RotateCcw aria-hidden="true" />
                Sign another
              </Button>
              <Button
                onClick={() =>
                  downloadBytes(outcome.result.sidecar, `${safeBaseName(outcome.name)}.aegis.json`, 'application/json')
                }
              >
                <Download aria-hidden="true" />
                Download stamp
              </Button>
            </div>
          </div>
          <StatGrid>
            <Stat
              label="Resolution"
              value={outcome.metadata.width ? `${outcome.metadata.width} × ${outcome.metadata.height}` : 'Unknown'}
              hint="Read from the container, not decoded."
            />
            <Stat
              label="Duration"
              value={outcome.metadata.durationSec ? `${outcome.metadata.durationSec.toFixed(1)} s` : 'Unknown'}
              hint="Recorded in the signed stamp."
            />
            <Stat label="Fingerprint" value="SHA-256" hint="Covers every byte, so any edit or re-encode is detected." />
            <Stat label="Watermark id" value={outcome.result.manifest.watermarkId.slice(0, 8)} hint="Links the stamp to this file." />
          </StatGrid>
        </div>
      )}

      <div aria-live="polite" className="text-sm text-muted-foreground">
        {shield.busy && (
          <span className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Fingerprinting and signing the video…
          </span>
        )}
      </div>
      {shield.error && <InlineMessage tone="error">{shield.error}</InlineMessage>}

      {outcome && (
        <VerdictCard
          result={outcome.selfCheck.result}
          signerFingerprint={outcome.selfCheck.signerFingerprint}
          headingLevel="h3"
          title="Self-check of the new stamp"
        />
      )}
    </div>
  )
}
