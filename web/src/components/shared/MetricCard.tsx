interface MetricCardProps {
  label: string
  value: string
  unit?: string
  placeholder?: boolean
}

export function MetricCard({ label, value, unit, placeholder = false }: MetricCardProps) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p
        className={`mt-1 text-2xl font-semibold ${
          placeholder ? 'text-slate-300' : 'text-ink'
        }`}
      >
        {value}
        {unit && !placeholder && (
          <span className="ml-1 text-sm font-normal text-slate-500">{unit}</span>
        )}
      </p>
    </div>
  )
}
