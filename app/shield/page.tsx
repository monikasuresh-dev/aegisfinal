import type { Metadata } from 'next'
import { ShieldCheck } from 'lucide-react'
import { PageIntro } from '@/components/page-intro'
import { ShieldTabs } from '@/components/shield/shield-tabs'

export const metadata: Metadata = {
  title: 'Shield Studio',
  description:
    'Add an invisible anti-cloning layer, a hidden watermark and a signed provenance stamp to photos and voice clips, and a signed stamp to videos, before you post them.',
}

export default function ShieldPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 md:py-14">
      <PageIntro
        eyebrow="Shield Studio"
        icon={ShieldCheck}
        title="Protect it before you post it"
        description={
          <p className="leading-relaxed">
            Your photo or voice note still looks and sounds the same to people, but carries an invisible layer that throws off face-swap
            and voice-cloning models, plus a signed stamp that proves it came from you. Videos get the signed stamp too. Nothing is
            uploaded: all processing happens on this device.
          </p>
        }
      />
      <ShieldTabs />
    </div>
  )
}
