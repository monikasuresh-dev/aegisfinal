import { CheckCircle2, CircleDashed, ShieldAlert, ShieldCheck, ShieldQuestion, ShieldX, XCircle, type LucideIcon } from 'lucide-react'
import type { Verdict, VerificationResult } from '@/lib/provenance/verdict'
import { TONE_BORDER, TONE_SURFACE, VERDICT_LABEL, VERDICT_TONE, formatPercent } from '@/lib/ui/presentation'
import { cn } from '@/lib/utils'
import { ManifestDetails } from './manifest-details'

const VERDICT_ICON: Record<Verdict, LucideIcon> = {
  authentic: ShieldCheck,
  stripped: ShieldAlert,
  tampered: ShieldX,
  unprotected: ShieldQuestion,
}

type CheckState = 'pass' | 'fail' | 'absent'

const CHECK_ICON: Record<CheckState, { icon: LucideIcon; className: string; label: string }> = {
  pass: { icon: CheckCircle2, className: 'text-safe', label: 'Passed' },
  fail: { icon: XCircle, className: 'text-danger', label: 'Failed' },
  absent: { icon: CircleDashed, className: 'text-muted-foreground', label: 'Not present' },
}

function Check({ state, title, detail }: { state: CheckState; title: string; detail: string }) {
  const { icon: Icon, className, label } = CHECK_ICON[state]
  return (
    <li className="flex items-start gap-3">
      <Icon className={cn('mt-0.5 size-5 shrink-0', className)} aria-hidden="true" />
      <div className="flex flex-col">
        <span className="font-medium">
          {title}
          <span className="sr-only">: {label}</span>
        </span>
        <span className="text-sm text-muted-foreground">{detail}</span>
      </div>
    </li>
  )
}

interface VerdictCardProps {
  result: VerificationResult
  signerFingerprint: string | null
  /** Heading level so the card nests correctly in each page outline. */
  headingLevel?: 'h2' | 'h3'
  title?: string
}

export function VerdictCard({ result, signerFingerprint, headingLevel: Heading = 'h2', title }: VerdictCardProps) {
  const tone = VERDICT_TONE[result.verdict]
  const Icon = VERDICT_ICON[result.verdict]
  const hasStamp = result.manifest !== null
  const isVideo = result.manifest?.kind === 'video'
  const watermarkDetail = result.watermark.detected
    ? `Hidden ID ${result.watermark.id ?? 'unknown'} recovered (${formatPercent(result.watermark.confidence)} confidence).`
    : isVideo
      ? 'Videos are signed without re-encoding, so no watermark is embedded.'
      : 'No Aegis watermark found in the pixels or audio samples.'
  const fingerprintDetail = isVideo
    ? 'SHA-256 of every byte of the video file versus the signed value.'
    : 'SHA-256 of the decoded pixels or samples versus the signed value.'

  return (
    <section aria-label={title ?? 'Verification result'} className={cn('flex flex-col gap-4 rounded-xl border-2 bg-card p-5', TONE_BORDER[tone])}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn('flex size-10 items-center justify-center rounded-lg', TONE_SURFACE[tone])}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="flex flex-col">
          <span className={cn('w-fit rounded-full px-2 py-0.5 text-xs font-semibold', TONE_SURFACE[tone])}>
            {VERDICT_LABEL[result.verdict]}
          </span>
          <Heading className="text-lg font-semibold text-balance">{result.headline}</Heading>
        </div>
      </div>

      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
        {result.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>

      <ul className="flex flex-col gap-3 border-t pt-4" aria-label="Individual checks">
        <Check
          state={hasStamp ? (result.signatureValid ? 'pass' : 'fail') : 'absent'}
          title="Signature"
          detail={hasStamp ? 'ECDSA P-256 signature over the stamp.' : 'No signed stamp in this file.'}
        />
        <Check
          state={hasStamp ? (result.hashMatches ? 'pass' : 'fail') : 'absent'}
          title="Content fingerprint"
          detail={hasStamp ? fingerprintDetail : 'Nothing to compare against.'}
        />
        <Check state={result.watermark.detected ? 'pass' : 'absent'} title="Invisible watermark" detail={watermarkDetail} />
      </ul>

      {result.manifest && <ManifestDetails manifest={result.manifest} signerFingerprint={signerFingerprint} />}
    </section>
  )
}
