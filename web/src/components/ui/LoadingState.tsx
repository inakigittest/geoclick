interface LoadingStateProps {
  message?: string
}

export function LoadingState({ message = 'Cargando…' }: LoadingStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
      <span
        className="h-8 w-8 motion-safe:animate-spin rounded-full border-2 border-slate-300 border-t-brand"
        role="status"
        aria-label="Cargando"
      />
      <p className="text-sm">{message}</p>
    </div>
  )
}
