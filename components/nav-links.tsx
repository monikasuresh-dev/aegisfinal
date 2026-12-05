'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const LINKS = [
  { href: '/shield', label: 'Shield Studio' },
  { href: '/detect', label: 'Live Detector' },
  { href: '/verify', label: 'Verify' },
  { href: '/how-it-works', label: 'How it works' },
] as const

export function NavLinks() {
  const pathname = usePathname()

  return (
    <nav aria-label="Primary">
      <ul className="flex flex-wrap items-center gap-1">
        {LINKS.map(({ href, label }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground',
                  active && 'bg-secondary text-foreground',
                )}
              >
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
