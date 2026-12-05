import type { LucideIcon } from 'lucide-react'

interface PageIntroProps {
  eyebrow: string
  title: string
  description: React.ReactNode
  icon: LucideIcon
}

export function PageIntro({ eyebrow, title, description, icon: Icon }: PageIntroProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-sm font-medium text-primary">
        <Icon className="size-4" aria-hidden="true" />
        {eyebrow}
      </p>
      <h1 className="text-3xl font-semibold tracking-tight text-balance md:text-4xl">{title}</h1>
      <div className="max-w-2xl text-pretty text-muted-foreground">{description}</div>
    </div>
  )
}
