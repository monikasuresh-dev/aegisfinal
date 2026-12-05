import type { Metadata } from 'next'
import { BookOpen } from 'lucide-react'
import { DetectExplainer } from '@/components/how-it-works/detect-explainer'
import { LimitsExplainer } from '@/components/how-it-works/limits-explainer'
import { ShieldExplainer } from '@/components/how-it-works/shield-explainer'
import { PageIntro } from '@/components/page-intro'

export const metadata: Metadata = {
  title: 'How it works',
  description:
    'The cloaking, watermarking, signing and live detection techniques behind Aegis, the thresholds it uses and the limits you should know about.',
}

const SECTIONS = [
  { id: 'shield', label: 'Shield' },
  { id: 'detect', label: 'Detect' },
  { id: 'limits', label: 'Privacy and limits' },
] as const

export default function HowItWorksPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-10 md:py-14">
      <PageIntro
        eyebrow="How it works"
        icon={BookOpen}
        title="What Aegis actually does to your media"
        description={
          <p className="leading-relaxed">
            Every protection below runs in your browser. The numbers quoted are the exact thresholds the app uses.
          </p>
        }
      />
      <nav aria-label="On this page">
        <ul className="flex flex-wrap gap-2">
          {SECTIONS.map(({ id, label }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="flex min-h-11 items-center rounded-md border px-4 text-sm font-medium transition-colors hover:bg-secondary"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <ShieldExplainer />
      <DetectExplainer />
      <LimitsExplainer />
    </div>
  )
}
