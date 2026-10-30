interface BrandMarkProps {
  /** Hides the wordmark, leaving only the symbol. */
  compact?: boolean
}

/**
 * The GeoClick! mark: an area outline with its vertices, the one thing every
 * query starts from. Drawn in the data hue so it matches the area on the map.
 */
export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0 text-accent">
        <path d="M5 7 L17 3.5 L20.5 15 L9 20.5 Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        {[
          [5, 7],
          [17, 3.5],
          [20.5, 15],
          [9, 20.5],
        ].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2" fill="#ffffff" stroke="currentColor" strokeWidth="1.4" />
        ))}
      </svg>
      {!compact && <span className="text-base font-semibold tracking-tight text-ink">GeoClick!</span>}
    </span>
  )
}
