import type { Metadata } from 'next'
import { ScanFace } from 'lucide-react'
import { LiveDetector } from '@/components/detect/live-detector'
import { PageIntro } from '@/components/page-intro'

export const metadata: Metadata = {
  title: 'Live Detector',
  description:
    'Watch a camera, a shared video-call tab or a video file and get an alert within a second when a face-swap or cloned voice appears, with the exact seconds and face regions flagged.',
}

export default function DetectPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 md:py-14">
      <PageIntro
        eyebrow="Live Detector"
        icon={ScanFace}
        title="Is the person on this call real?"
        description={
          <p className="leading-relaxed">
            Aegis watches for the tells that real-time face-swaps and voice clones leave behind: a missing pulse, frozen blinks, a
            blurred face edge, mismatched skin, lips out of sync and a voice that is too steady. It alerts you the moment the evidence
            adds up and marks exactly when and where.
          </p>
        }
      />
      <LiveDetector />
    </div>
  )
}
