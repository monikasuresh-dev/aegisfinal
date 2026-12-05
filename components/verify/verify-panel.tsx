'use client'

import { FileJson, FileSearch, Loader2, RotateCcw } from 'lucide-react'
import { FileDrop } from '@/components/file-drop'
import { InlineMessage } from '@/components/inline-message'
import { VerdictCard } from '@/components/provenance/verdict-card'
import { Button } from '@/components/ui/button'
import { ACCEPT_ATTR } from '@/lib/media/validate'
import { VERDICT_LABEL, VERDICT_TONE, TONE_TEXT } from '@/lib/ui/presentation'
import type { Verdict } from '@/lib/provenance/verdict'
import { cn } from '@/lib/utils'
import { useVerify } from './use-verify'

const VERDICT_MEANING: Record<Verdict, string> = {
  authentic: 'The signed stamp matches the content byte-for-byte and the hidden watermark agrees with it.',
  stripped: 'The hidden watermark is present but the signed stamp was removed, typically by re-uploading or screenshotting.',
  tampered: 'A stamp is present but the content no longer matches what was signed. Treat this file as edited or fake.',
  unprotected: 'No Aegis stamp or watermark was found. This says nothing either way about whether it is real.',
}

export function VerifyPanel() {
  const { busy, error, verified, pendingVideo, verify, attachStamp, reset } = useVerify()

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <FileDrop
          id="verify-file"
          label="Choose a photo, voice clip or video to check"
          hint="Works on files protected with Shield Studio, including copies that lost their metadata."
          accept={`${ACCEPT_ATTR.image},${ACCEPT_ATTR.audio},${ACCEPT_ATTR.video}`}
          icon={FileSearch}
          onFile={verify}
          disabled={busy}
        />
        {pendingVideo && (
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-5">
            <p className="text-sm leading-relaxed">
              <span className="font-medium">{pendingVideo.name}</span> is a video. Its stamp travels as a separate{' '}
              <code className="font-mono">.aegis.json</code> file published next to it.
            </p>
            <FileDrop
              id="verify-stamp"
              label="Add the video's .aegis.json stamp"
              hint="The stamp is checked against every byte of the video."
              accept="application/json,.json"
              icon={FileJson}
              onFile={attachStamp}
              disabled={busy}
            />
            <Button variant="outline" onClick={() => attachStamp(null)} disabled={busy} className="self-start">
              Check without a stamp
            </Button>
          </div>
        )}
        <div aria-live="polite" className="text-sm text-muted-foreground">
          {busy && (
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Checking signature, content hash and watermark…
            </span>
          )}
        </div>
        {error && <InlineMessage tone="error">{error}</InlineMessage>}
      </div>

      {verified && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="truncate text-sm text-muted-foreground">{verified.name}</span>
            <Button variant="outline" onClick={reset}>
              <RotateCcw aria-hidden="true" />
              Check another file
            </Button>
          </div>
          <VerdictCard
            result={verified.inspection.result}
            signerFingerprint={verified.inspection.signerFingerprint}
            headingLevel="h2"
            title="Verification result"
          />
        </div>
      )}

      <section aria-labelledby="verdicts-heading" className="flex flex-col gap-4">
        <h2 id="verdicts-heading" className="text-lg font-semibold">
          What each verdict means
        </h2>
        <dl className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(Object.keys(VERDICT_MEANING) as Verdict[]).map((verdict) => (
            <div key={verdict} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <dt className={cn('font-medium', TONE_TEXT[VERDICT_TONE[verdict]])}>{VERDICT_LABEL[verdict]}</dt>
              <dd className="text-sm leading-relaxed text-muted-foreground">{VERDICT_MEANING[verdict]}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
