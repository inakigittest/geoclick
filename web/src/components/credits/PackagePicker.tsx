import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CREDIT_PACKAGES } from '../../domain/pricing'
import type { CreditPackage, PaymentOrder } from '../../domain/types'
import { formatClp, formatCredits } from '../../utils/format'
import { Button } from '../ui/Button'
import { TestPaymentNotice } from './TestPaymentNotice'

function PackageRow({ pkg, busy, onBuy }: { pkg: CreditPackage; busy: boolean; onBuy: () => void }) {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{pkg.name}</p>
        <p className="num text-[13px] text-muted">
          {formatCredits(pkg.credits)}
          {pkg.monthly ? ' al mes' : ''} · {formatClp(Math.round(pkg.priceClp / pkg.credits))} por crédito
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="num text-sm text-ink">{formatClp(pkg.priceClp)}</span>
        <Button variant="secondary" disabled={busy} onClick={onBuy} aria-label={`Comprar ${pkg.name} por ${formatClp(pkg.priceClp)}`}>
          Comprar
        </Button>
      </div>
    </li>
  )
}

interface PackagePickerProps {
  title: string
  /** One sentence on how it is paid and where the credits land. */
  note: string
  /** Opens the order: for the account, or for an organisation's pool. */
  createOrder: (packageId: string) => Promise<PaymentOrder>
}

/** Packages and academic plans (ES2 report), each bought through the gateway. */
export function PackagePicker({ title, note, createOrder }: PackagePickerProps) {
  const navigate = useNavigate()
  const [buying, setBuying] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const packages = CREDIT_PACKAGES.filter((pkg) => !pkg.monthly)
  const plans = CREDIT_PACKAGES.filter((pkg) => pkg.monthly)

  async function buy(pkg: CreditPackage) {
    setBuying(pkg.id)
    setError(null)
    try {
      const order = await createOrder(pkg.id)
      // The simulator lives in the app; a real gateway is another site.
      if (order.paymentUrl.startsWith('/')) navigate(order.paymentUrl)
      else window.location.assign(order.paymentUrl)
    } catch {
      setError('No se pudo abrir el pago. Intenta de nuevo en un momento.')
      setBuying(null)
    }
  }

  return (
    <section aria-labelledby="recargar-titulo" className="flex flex-col gap-1">
      <h2 id="recargar-titulo" className="text-base font-medium text-ink">
        {title}
      </h2>
      <p className="text-[13px] text-muted">{note}</p>
      <TestPaymentNotice className="mt-2" />
      <ul className="divide-y divide-rule">
        {packages.map((pkg) => (
          <PackageRow key={pkg.id} pkg={pkg} busy={buying !== null} onBuy={() => buy(pkg)} />
        ))}
      </ul>
      <h3 className="mt-4 text-sm text-muted">Planes académicos, mensuales</h3>
      <ul className="divide-y divide-rule">
        {plans.map((pkg) => (
          <PackageRow key={pkg.id} pkg={pkg} busy={buying !== null} onBuy={() => buy(pkg)} />
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-negative">
          {error}
        </p>
      )}
    </section>
  )
}
