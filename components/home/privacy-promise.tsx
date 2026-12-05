import Link from 'next/link'

const PROMISES = [
  { title: 'Nothing leaves your device', body: 'Every frame, sample and file is processed in this browser tab. There is no server to upload to.' },
  { title: 'Your key stays yours', body: 'Signing keys are generated as non-extractable browser keys. Not even Aegis can read them.' },
  { title: 'Honest about limits', body: 'Scores are evidence, not verdicts. Aegis tells you how confident it is and what it cannot see.' },
] as const

export function PrivacyPromise() {
  return (
    <section aria-labelledby="privacy-heading">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-14 md:py-20">
        <h2 id="privacy-heading" className="text-3xl font-semibold tracking-tight text-balance">
          Built so you never have to trust us with your face
        </h2>
        <dl className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {PROMISES.map(({ title, body }) => (
            <div key={title} className="flex flex-col gap-2">
              <dt className="font-semibold">{title}</dt>
              <dd className="leading-relaxed text-muted-foreground">{body}</dd>
            </div>
          ))}
        </dl>
        <Link href="/how-it-works" className="self-start font-medium text-primary underline underline-offset-4">
          Read exactly how each protection works
        </Link>
      </div>
    </section>
  )
}
