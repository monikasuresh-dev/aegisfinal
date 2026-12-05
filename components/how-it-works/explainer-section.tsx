import type { ReactNode } from 'react'

export interface ExplainerItem {
  title: string
  body: ReactNode
}

interface ExplainerSectionProps {
  id: string
  title: string
  intro: ReactNode
  items: readonly ExplainerItem[]
}

export function ExplainerSection({ id, title, intro, items }: ExplainerSectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex scroll-mt-20 flex-col gap-6 border-t pt-10">
      <div className="flex flex-col gap-2">
        <h2 id={`${id}-heading`} className="text-2xl font-semibold tracking-tight text-balance">
          {title}
        </h2>
        <p className="leading-relaxed text-pretty text-muted-foreground">{intro}</p>
      </div>
      <dl className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2">
        {items.map(({ title: itemTitle, body }) => (
          <div key={itemTitle} className="flex flex-col gap-1.5">
            <dt className="font-semibold">{itemTitle}</dt>
            <dd className="text-sm leading-relaxed text-muted-foreground">{body}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
