import { useId, type InputHTMLAttributes } from 'react'

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string
  /** A rule the value must meet, shown beside the field (e.g. password length). */
  hint?: string
  error?: string
}

/** Label above, the field, then its rule and its error, both tied to it for screen readers. */
export function Field({ label, hint, error, className, ...input }: FieldProps) {
  const id = useId()
  const hintId = `${id}-ayuda`
  const errorId = `${id}-error`
  // An error replaces the rule it repeats.
  const showHint = hint && !error
  const describedBy = [showHint && hintId, error && errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ''}`}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`h-10 rounded-md border bg-surface px-3 text-sm text-ink placeholder:text-faint ${
          error ? 'border-negative' : 'border-control'
        }`}
        {...input}
      />
      {showHint && (
        <p id={hintId} className="text-[13px] text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-[13px] text-negative">
          {error}
        </p>
      )}
    </div>
  )
}
