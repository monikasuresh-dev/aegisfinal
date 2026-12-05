import type { Metadata } from 'next'
import { BadgeCheck } from 'lucide-react'
import { PageIntro } from '@/components/page-intro'
import { VerifyPanel } from '@/components/verify/verify-panel'

export const metadata: Metadata = {
  title: 'Verify',
  description: 'Check whether a photo, voice clip or video carries an intact Aegis provenance stamp, was stripped, or was tampered with.',
}

export default function VerifyPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10 md:py-14">
      <PageIntro
        eyebrow="Verify"
        icon={BadgeCheck}
        title="Is this really the original?"
        description={
          <p className="leading-relaxed">
            Aegis checks the signed stamp, recomputes the content hash and reads the hidden watermark, so it can tell an intact original
            from a copy whose stamp was stripped or whose pixels were changed.
          </p>
        }
      />
      <VerifyPanel />
    </div>
  )
}
