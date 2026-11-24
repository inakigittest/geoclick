import { useEffect, useState } from 'react'
import { testPaymentNotice, type PaymentModes } from '../../domain/paymentModes'
import type { PaymentGateway } from '../../domain/types'
import { useSession } from '../../hooks/useSession'
import type { Backend } from '../../services/contracts'

// One read per backend: the modes change only when the administrator switches a gateway.
const cache = new WeakMap<Backend, Promise<PaymentModes>>()

function modesOf(backend: Backend): Promise<PaymentModes> {
  if (!cache.has(backend)) {
    const modes = backend.payments.modes()
    // A failed read is tried again on the next screen.
    modes.catch(() => cache.delete(backend))
    cache.set(backend, modes)
  }
  return cache.get(backend)!
}

/** Before paying: says the payment is a test while the gateway is not in production. Nothing once it charges for real. */
export function TestPaymentNotice({ gateways, className = '' }: { gateways?: PaymentGateway[]; className?: string }) {
  const { backend } = useSession()
  const [modes, setModes] = useState<PaymentModes | null>(null)

  useEffect(() => {
    let cancelled = false
    modesOf(backend)
      .then((result) => !cancelled && setModes(result))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [backend])

  const notice = modes && testPaymentNotice(modes, gateways)
  if (!notice) return null
  return (
    <p className={`rounded-md border border-pill-warning-line bg-pill-warning-bg px-3 py-2 text-[13px] text-pill-warning-ink ${className}`}>
      <strong className="font-medium">{notice.lead}</strong> {notice.detail}
    </p>
  )
}
