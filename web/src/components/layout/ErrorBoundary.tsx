import { Component, type ReactNode } from 'react'
import { Button, LinkButton } from '../ui/Button'

interface ErrorBoundaryProps {
  children: ReactNode
  /** When it changes (another page), a failed screen tries again. */
  resetKey: string
}

/**
 * Catches a screen that fails to draw, so the person gets a notice and a way out instead of a blank page
 * (seen on 01-11-2026: a page open across an update met a layer it didn't know). Moving to another page
 * tries again.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-16">
        <h1 className="text-[28px] font-semibold text-ink">Algo falló al mostrar esta página</h1>
        <p className="text-sm text-ink">
          Recarga la página para seguir. Si GeoClick! se actualizó mientras la tenías abierta, al recargar se usa la versión nueva.
          Tus consultas y créditos no se pierden.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => window.location.reload()}>Recargar la página</Button>
          <LinkButton to="/" variant="secondary">
            Ir al inicio
          </LinkButton>
        </div>
      </div>
    )
  }
}
