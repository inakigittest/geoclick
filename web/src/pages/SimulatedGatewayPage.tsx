import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { CREDIT_PACKAGES } from '../domain/pricing'
import type { PaymentOrder } from '../domain/types'
import { useSession } from '../hooks/useSession'
import type { SimulatedOutcome } from '../services/contracts'
import { formatClp, formatCredits } from '../utils/format'

const GATEWAY_NAMES = { flow: 'Flow (tarjeta)', khipu: 'Khipu (transferencia)' }

function useCountdown(until: string | undefined): string {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  if (!until) return ''
  const seconds = Math.max(0, Math.round((Date.parse(until) - now) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * Stands in for the gateway's own page while payments are simulated. It is
 * deliberately plain and names itself a simulator: it must never pass for
 * Flow or Khipu. With a real gateway the browser goes to their site instead.
 */
export function SimulatedGatewayPage() {
  const { orderId = '' } = useParams()
  const { backend } = useSession()
  const navigate = useNavigate()
  const [order, setOrder] = useState<PaymentOrder | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const remaining = useCountdown(order?.expiresAt)

  useEffect(() => {
    let cancelled = false
    backend.payments
      .getOrder(orderId)
      .then((found) => !cancelled && setOrder(found))
      .catch(() => !cancelled && setOrder(null))
    return () => {
      cancelled = true
    }
  }, [backend, orderId])

  const back = `/pago/retorno?orden=${encodeURIComponent(orderId)}`

  async function resolve(outcome: SimulatedOutcome) {
    if (!backend.simulatedGateway) return
    setBusy(true)
    await backend.simulatedGateway.resolve(orderId, outcome)
    navigate(back)
  }

  if (order === undefined) return <LoadingState message="Abriendo la pasarela…" />

  const pkg = order && CREDIT_PACKAGES.find((candidate) => candidate.id === order.packageId)

  return (
    <div className="min-h-dvh bg-raised px-4 py-12">
      <title>Pasarela de pago simulada</title>
      <main className="mx-auto flex max-w-md flex-col gap-6 rounded-lg border border-line bg-surface p-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold text-ink">Pasarela de pago simulada</h1>
          <p className="text-sm text-muted">
            Modo de prueba de GeoClick!{order && ` en lugar de ${GATEWAY_NAMES[order.gateway]}`}. No se mueve dinero.
          </p>
        </div>

        {!order || !backend.simulatedGateway ? (
          <p className="text-sm text-ink">Esta orden no existe o los pagos no están en modo de prueba.</p>
        ) : (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted">Comercio</dt>
              <dd className="text-ink">GeoClick!</dd>
              <dt className="text-muted">Detalle</dt>
              <dd className="text-ink">
                {pkg?.name} · {formatCredits(order.credits)}
              </dd>
              <dt className="text-muted">Orden</dt>
              <dd className="num break-all text-ink">{order.id}</dd>
              <dt className="text-muted">Monto</dt>
              <dd className="num text-2xl font-medium text-ink">{formatClp(order.amountClp)}</dd>
            </dl>

            {order.status === 'pendiente' ? (
              <>
                <p className="num text-sm text-muted">La orden vence en {remaining}.</p>
                <div className="flex flex-col gap-2">
                  <Button size="lg" disabled={busy} onClick={() => resolve('aprobar')}>
                    Aprobar pago
                  </Button>
                  <Button variant="secondary" size="lg" disabled={busy} onClick={() => resolve('rechazar')}>
                    Rechazar pago
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-ink">Esta orden ya no está pendiente ({order.status}).</p>
            )}

            <Link to={back} className="self-start text-sm text-ink underline decoration-control underline-offset-4 hover:decoration-ink">
              Volver a GeoClick! sin pagar
            </Link>
          </>
        )}
      </main>
    </div>
  )
}
