interface PendingPageProps {
  title: string
  /** One sentence on what the screen answers. */
  summary: string
  /** What the screen will hold, in the words of the use cases. */
  contents: string[]
  useCases: string
  step: string
}

/**
 * Holds a route whose screen is built in a later step of objective 1, so the
 * navigation and the shell can be reviewed whole from the start.
 */
export function PendingPage({ title, summary, contents, useCases, step }: PendingPageProps) {
  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <title>{`${title} · GeoClick!`}</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold text-ink">{title}</h1>
        <p className="text-sm text-muted">{summary}</p>
      </div>

      <section
        aria-labelledby="pendiente-titulo"
        className="max-w-2xl rounded-lg border border-dashed border-control p-5"
      >
        <h2 id="pendiente-titulo" className="text-base font-medium text-ink">
          En construcción: {step}
        </h2>
        <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink">
          {contents.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted">Casos de uso: {useCases}</p>
      </section>
    </div>
  )
}
