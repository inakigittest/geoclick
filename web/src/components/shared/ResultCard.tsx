import type { ReactNode } from 'react'

interface ResultCardProps {
  title: string
  badge?: string
  children: ReactNode
}

export function ResultCard({ title, badge, children }: ResultCardProps) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold text-ink">{title}</h3>
        {badge && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
            {badge}
          </span>
        )}
      </div>
      {children}
    </section>
  )
}
