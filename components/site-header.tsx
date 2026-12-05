import Link from 'next/link'
import { ShieldHalf } from 'lucide-react'
import { NavLinks } from '@/components/nav-links'

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2 rounded-md font-semibold tracking-tight"
          aria-label="Aegis home"
        >
          <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ShieldHalf className="size-5" aria-hidden="true" />
          </span>
          <span className="text-lg">Aegis</span>
        </Link>
        <NavLinks />
      </div>
    </header>
  )
}
