import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { spentInMonth, withRunningBalance, type MovementRow } from '../domain/credits'
import { AREA_LIMIT_KM2, CREDIT_PACKAGES, DOUBLE_PRICE_ABOVE_KM2 } from '../domain/pricing'
import type { CreditMovement, CreditPackage } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { formatDate } from '../utils/dates'
import { formatClp, formatCredits, formatInteger } from '../utils/format'

const MOVEMENT_LABELS: Record<CreditMovement['type'], string> = {
  compra: 'Compra',
  asignacion: 'Asignación',
  consumo: 'Consulta',
  devolucion: 'Devolución',
}

const signed = new Intl.NumberFormat('es-CL', { signDisplay: 'always' })
const link = 'text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

function MovementDetail({ movement }: { movement: MovementRow }) {
  if (movement.queryId) {
    return (
      <>
        {movement.type === 'devolucion' ? 'No entregado en ' : ''}
        <Link to={`/consultas/${movement.queryId}`} className={link}>
          {movement.queryId}
        </Link>
      </>
    )
  }
  if (movement.packageId) return <>{CREDIT_PACKAGES.find((pkg) => pkg.id === movement.packageId)?.name ?? movement.packageId}</>
  if (movement.type === 'asignacion') return <>De la bolsa de tu organización</>
  return null
}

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

/** CU-15 and CU-16: the balance, where it came from and went, and how to top it up. */
export function CreditsPage() {
  const { backend, profile, balance, refresh } = useSession()
  const navigate = useNavigate()
  const [movements, setMovements] = useState<CreditMovement[] | null>(null)
  const [buying, setBuying] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [changingType, setChangingType] = useState(false)

  useEffect(() => {
    let cancelled = false
    backend.credits.listMovements().then((list) => !cancelled && setMovements(list))
    return () => {
      cancelled = true
    }
  }, [backend, balance])

  async function buy(pkg: CreditPackage) {
    setBuying(pkg.id)
    setError(null)
    try {
      const order = await backend.payments.createOrder(pkg.id)
      // The simulator lives in the app; a real gateway is another site.
      if (order.paymentUrl.startsWith('/')) navigate(order.paymentUrl)
      else window.location.assign(order.paymentUrl)
    } catch {
      setError('No se pudo abrir el pago. Intenta de nuevo en un momento.')
      setBuying(null)
    }
  }

  async function switchUserType() {
    if (!profile) return
    setChangingType(true)
    await backend.auth.setUserType(profile.userType === 'normal' ? 'avanzado' : 'normal')
    await refresh()
    setChangingType(false)
  }

  if (!profile || balance === null) return <LoadingState message="Cargando tus créditos…" />

  const rows = movements ? withRunningBalance(movements) : null
  const spent = movements ? spentInMonth(movements, new Date()) : null
  const packages = CREDIT_PACKAGES.filter((pkg) => !pkg.monthly)
  const plans = CREDIT_PACKAGES.filter((pkg) => pkg.monthly)
  const advanced = profile.userType === 'avanzado'

  return (
    <div className="flex flex-col gap-8 p-6 lg:p-8">
      <title>Créditos · GeoClick!</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold text-ink">Créditos</h1>
        <p className="text-sm text-muted">Los créditos no vencen. Cada consulta cobra solo lo que entrega.</p>
      </div>

      <dl className="grid grid-cols-2 gap-6 rounded-lg border border-line p-5 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted">Saldo</dt>
          <dd className="num whitespace-nowrap text-[28px] font-medium leading-none text-ink sm:text-[32px]">{formatCredits(balance)}</dd>
        </div>
        {/* With a cap, the cap figure already says what was spent this month. */}
        {!profile.monthlyCap && (
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-muted">Gastado este mes</dt>
            <dd className="num whitespace-nowrap text-2xl text-ink">{spent === null ? '—' : formatCredits(spent)}</dd>
          </div>
        )}
        {profile.monthlyCap && (
          <div className="flex flex-col gap-2 sm:col-span-2">
            <dt className="text-sm text-muted">Tope mensual de tu organización</dt>
            <dd className="flex flex-col gap-1.5">
              <span className="num text-2xl text-ink">
                {formatInteger(profile.creditsThisMonth)} <span className="text-base text-muted">de {formatInteger(profile.monthlyCap)}</span>
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-active" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{ width: `${Math.min(100, (profile.creditsThisMonth / profile.monthlyCap) * 100)}%` }}
                />
              </span>
            </dd>
          </div>
        )}
      </dl>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-labelledby="movimientos-titulo" className="flex flex-col gap-3">
          <h2 id="movimientos-titulo" className="text-base font-medium text-ink">
            Movimientos
          </h2>
          {!rows ? (
            <p className="text-sm text-muted">Cargando…</p>
          ) : rows.length === 0 ? (
            <p className="rounded-md border border-dashed border-control px-4 py-5 text-sm text-ink">Aún no hay movimientos.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  <th scope="col" className="pb-2 text-left font-normal">Fecha</th>
                  <th scope="col" className="pb-2 text-left font-normal">Movimiento</th>
                  <th scope="col" className="pb-2 text-right font-normal">Créditos</th>
                  <th scope="col" className="hidden pb-2 text-right font-normal sm:table-cell">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((movement) => (
                  <tr key={movement.id} className="border-t border-rule align-top">
                    <td className="num py-2.5 pr-4 text-muted">{formatDate(movement.createdAt)}</td>
                    <td className="py-2.5 pr-4 text-ink">
                      {MOVEMENT_LABELS[movement.type]}
                      <span className="block text-[13px] text-muted">
                        <MovementDetail movement={movement} />
                      </span>
                    </td>
                    <td className={`num py-2.5 text-right ${movement.credits > 0 ? 'text-positive' : 'text-ink'}`}>
                      {signed.format(movement.credits)}
                    </td>
                    <td className="num hidden py-2.5 pl-4 text-right text-muted sm:table-cell">{formatInteger(movement.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="recargar-titulo" className="flex flex-col gap-1">
            <h2 id="recargar-titulo" className="text-base font-medium text-ink">
              Recargar
            </h2>
            <p className="text-[13px] text-muted">
              Pago con {profile.accountType === 'organizacion' ? 'Khipu (transferencia)' : 'Flow (tarjeta)'}; los créditos se cargan al
              confirmarse el pago.
            </p>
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

          <section id="tipo-usuario" aria-labelledby="tipo-titulo" className="flex flex-col gap-3 rounded-lg border border-line p-5">
            <h2 id="tipo-titulo" className="text-base font-medium text-ink">
              Tipo de usuario: {advanced ? 'avanzado' : 'normal'}
            </h2>
            <p className="text-sm text-ink">
              {advanced
                ? `Consultas de hasta ${AREA_LIMIT_KM2.avanzado} km². Sobre ${DOUBLE_PRICE_ABOVE_KM2} km², cada servicio cuesta el doble.`
                : `Consultas de hasta ${AREA_LIMIT_KM2.normal} km². Como avanzado llegas a ${AREA_LIMIT_KM2.avanzado} km²; sobre ${DOUBLE_PRICE_ABOVE_KM2} km², cada servicio cuesta el doble. El cambio no tiene costo.`}
            </p>
            <Button variant="secondary" className="self-start" disabled={changingType} onClick={switchUserType}>
              {advanced ? 'Volver a normal' : 'Pasar a avanzado'}
            </Button>
          </section>
        </div>
      </div>
    </div>
  )
}
