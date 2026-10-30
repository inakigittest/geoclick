interface BrandMarkProps {
  /** Hides the wordmark, leaving only the symbol. */
  compact?: boolean
}

/**
 * The GeoClick! mark, proposal 02 «Clic sobre el terreno»: a cursor clicking
 * on contour lines, the one action every query starts with. The orange is the
 * brand's own and lives only here; data keeps the teal.
 */
export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <BrandSymbol className="h-7 w-7 shrink-0" />
      {!compact && (
        <span className="font-brand text-[1.0625rem] font-bold leading-none tracking-[-0.02em] text-ink">
          Geo<span className="text-brand-click">Click!</span>
        </span>
      )}
    </span>
  )
}

export function BrandSymbol({ className }: { className?: string }) {
  return (
    <svg viewBox="1.5 13.5 82 82" aria-hidden="true" className={className}>
      <g fill="none" stroke="currentColor" strokeWidth="5" className="text-ink">
        <ellipse cx="42" cy="44" rx="38" ry="28" />
        <ellipse cx="42" cy="44" rx="24" ry="17.5" opacity="0.7" />
      </g>
      <path
        d="M42 44 L42 88 L52.5 77.5 L60 93 L67.5 89.5 L60 74.5 L75 74.5 Z"
        fill="var(--color-brand-click)"
        stroke="#ffffff"
        strokeWidth="4"
        strokeLinejoin="round"
      />
    </svg>
  )
}
