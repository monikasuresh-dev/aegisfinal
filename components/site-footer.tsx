import { Lock } from 'lucide-react'

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
        <p className="flex items-center gap-2">
          <Lock className="size-4" aria-hidden="true" />
          On-device processing. Your media never leaves this browser tab.
        </p>
        <p>Aegis · Shield before you share, detect while you talk.</p>
      </div>
    </footer>
  )
}
