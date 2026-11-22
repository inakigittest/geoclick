import { useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LinkButton } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import type { PaymentOrder } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { formatCredits } from '../utils/format'

const POLL_MS = 1_500

/**
 * Where the gateway sends the browser back. It only reads the order: the
 * credits were loaded, or not, by the gateway's confirmation to the API.
 */
export function PaymentReturnPage() {
  const [params] = useSearchParams()
  const orderId = params.get('orden') ?? ''
  const { backend, profile, balance, refresh } = useSession()
  const [order, setOrder] = useState<PaymentOrder | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const found = await backend.payments.getOrder(orderId)
        if (cancelled) return
        setOrder(found)
        // Until the gateway answers, keep asking; once paid, the session and balance changed.
        if (found.status === 'pendiente') timer = setTimeout(poll, POLL_MS)
        else if (found.status === 'pagada') await refresh()
      } catch {
        if (!cancelled) setOrder(null)
      }
    }
    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [backend, orderId, refresh])

  if (order === undefined) return <LoadingState message="Revisando el pago…" />

  const link = 'text-ink underline decoration-control underline-offset-4 hover:decoration-ink'
  // The welcome e-mail is the server's to send; only the mock sends it so far (the real one comes with the API).
  const welcomed = profile && (backend.mail?.sent().some((mail) => mail.to === profile.email) ?? false)

  let title: string
  let body: ReactNode
  let action: ReactNode = null

  if (!order) {
    title = 'No encontramos esa orden'
    body = 'Revisa el enlace o vuelve a intentarlo desde tu cuenta.'
    action = <LinkButton to="/">Volver al inicio</LinkButton>
  } else if (order.status === 'pagada' && order.purpose === 'alta') {
    title = 'Tu cuenta está activa'
    body = (
      <>
        Cargamos {formatCredits(order.credits)} con el paquete x
        {order.beneficiary === 'organizacion' ? ' en la bolsa de tu organización; desde ahí los asignas a cada persona' : ''}.
        {welcomed && profile && ` Te enviamos un correo de bienvenida a ${profile.email}.`}
      </>
    )
    action =
      order.beneficiary === 'organizacion' ? (
        <LinkButton to="/organizacion">Asignar créditos</LinkButton>
      ) : (
        <LinkButton to="/consultar">Hacer tu primera consulta</LinkButton>
      )
  } else if (order.status === 'pagada' && order.beneficiary === 'organizacion') {
    title = 'Pago recibido'
    body = `Cargamos ${formatCredits(order.credits)} en la bolsa de tu organización.`
    action = <LinkButton to="/organizacion">Asignar créditos</LinkButton>
  } else if (order.status === 'pagada') {
    title = 'Pago recibido'
    body = `Cargamos ${formatCredits(order.credits)}.${balance !== null ? ` Tu saldo es de ${formatCredits(balance)}.` : ''}`
    action = <LinkButton to="/creditos">Ver mis créditos</LinkButton>
  } else if (order.status === 'pendiente') {
    title = 'Esperando la confirmación del pago'
    body = (
      <>
        Apenas la pasarela confirme, cargamos los créditos. Si no terminaste de pagar,{' '}
        {order.paymentUrl.startsWith('/') ? (
          <Link to={order.paymentUrl} className={link}>
            vuelve a la pasarela
          </Link>
        ) : (
          // Flow's own page (step 10.3), outside the app.
          <a href={order.paymentUrl} className={link}>
            vuelve a la pasarela
          </a>
        )}
        .
      </>
    )
  } else {
    const reason = order.status === 'rechazada' ? 'El pago fue rechazado' : 'La orden venció sin pago'
    title = reason
    body =
      order.purpose === 'alta'
        ? 'No se cargaron créditos y la cuenta no se activó. Puedes intentarlo de nuevo.'
        : 'No se cargaron créditos. Puedes intentarlo de nuevo.'
    const retry = order.purpose === 'alta' ? '/crear-cuenta' : order.beneficiary === 'organizacion' ? '/organizacion' : '/creditos'
    action = <LinkButton to={retry}>Intentar de nuevo</LinkButton>
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-16">
      <title>{`${title} · GeoClick!`}</title>
      <h1 className="text-[28px] font-semibold text-ink">{title}</h1>
      <p className="text-sm text-ink" role="status">
        {body}
      </p>
      {action && <div>{action}</div>}
    </div>
  )
}
