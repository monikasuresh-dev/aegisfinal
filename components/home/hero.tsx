import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AlertPreview } from './alert-preview'

export function Hero() {
  return (
    <section className="border-b">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-4 py-14 md:py-20 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex flex-col gap-6">
          <p className="text-sm font-semibold tracking-wide text-primary uppercase">Personal deepfake defence</p>
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">
            Protect your face before you post. Catch a fake one while you talk.
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-pretty text-muted-foreground">
            Aegis cloaks and signs your photos, videos and voice notes so they are harder to clone and easy to prove as yours. On a
            call, it watches the other face and voice and warns you within a second when something is synthetic.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" className="min-h-11" render={<Link href="/shield" />} nativeButton={false}>
              Shield my media
              <ArrowRight aria-hidden="true" />
            </Button>
            <Button size="lg" variant="outline" className="min-h-11" render={<Link href="/detect" />} nativeButton={false}>
              Start the live detector
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">Runs entirely in your browser. No account, no uploads.</p>
        </div>
        <AlertPreview />
      </div>
    </section>
  )
}
