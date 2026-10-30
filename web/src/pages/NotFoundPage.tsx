import { LinkButton } from '../components/ui/Button'

export function NotFoundPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-semibold text-ink">Página no encontrada</h1>
      <p className="text-slate-600">La ruta que buscas no existe.</p>
      <LinkButton to="/">Volver al inicio</LinkButton>
    </div>
  )
}
