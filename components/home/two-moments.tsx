import Link from 'next/link'
import { ArrowRight, ScanFace, ShieldCheck, type LucideIcon } from 'lucide-react'

interface Moment {
  when: string
  title: string
  icon: LucideIcon
  href: string
  cta: string
  steps: { title: string; body: string }[]
}

const MOMENTS: Moment[] = [
  {
    when: 'Before you post',
    title: 'Shield Studio',
    icon: ShieldCheck,
    href: '/shield',
    cta: 'Shield a photo, video or voice note',
    steps: [
      {
        title: 'Cloak',
        body: 'An invisible perturbation that degrades the face and voice features cloning models learn from.',
      },
      {
        title: 'Watermark',
        body: 'A hidden mark spread across the pixels or audio that survives compression, resizing and screenshots.',
      },
      {
        title: 'Sign',
        body: 'A cryptographic stamp tied to a key that never leaves your device, so anyone can check a file came from you untouched.',
      },
    ],
  },
  {
    when: 'During a call',
    title: 'Live Detector',
    icon: ScanFace,
    href: '/detect',
    cta: 'Watch a camera, call tab or video',
    steps: [
      {
        title: 'Watch',
        body: 'Point it at your camera, a shared Meet, Zoom or Teams tab, or a recorded video file.',
      },
      {
        title: 'Weigh',
        body: 'Seven face and voice signals are fused into one risk score that only counts evidence it is confident about.',
      },
      {
        title: 'Warn',
        body: 'An alert within a second of a swap, with the exact suspicious seconds and the face regions outlined.',
      },
    ],
  },
]

export function TwoMoments() {
  return (
    <section aria-labelledby="moments-heading" className="border-b">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-14 md:py-20">
        <div className="flex max-w-2xl flex-col gap-3">
          <h2 id="moments-heading" className="text-3xl font-semibold tracking-tight text-balance">
            Two moments where a deepfake is stopped
          </h2>
          <p className="leading-relaxed text-pretty text-muted-foreground">
            Clones are trained on what you post, and they do their damage live. Aegis covers both ends. Anything shielded can be
            checked later on the{' '}
            <Link href="/verify" className="font-medium text-foreground underline underline-offset-4">
              Verify page
            </Link>
            .
          </p>
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {MOMENTS.map(({ when, title, icon: Icon, href, cta, steps }) => (
            <article key={title} className="flex flex-col gap-6 rounded-xl border bg-card p-6">
              <header className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm text-muted-foreground">{when}</span>
                  <h3 className="text-xl font-semibold">{title}</h3>
                </div>
              </header>
              <ol className="flex flex-col gap-4">
                {steps.map((step) => (
                  <li key={step.title} className="flex flex-col gap-1 border-l-2 border-border pl-4">
                    <span className="font-medium">{step.title}</span>
                    <span className="text-sm leading-relaxed text-muted-foreground">{step.body}</span>
                  </li>
                ))}
              </ol>
              <Link
                href={href}
                className="mt-auto inline-flex min-h-11 items-center gap-2 self-start font-medium text-primary underline-offset-4 hover:underline"
              >
                {cta}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
