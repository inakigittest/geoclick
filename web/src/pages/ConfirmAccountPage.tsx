import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, LinkButton } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { CREDIT_PACKAGES, SIGNUP_PACKAGE_ID } from '../domain/pricing'
import { useSession } from '../hooks/useSession'
import { formatClp, formatCredits } from '../utils/format'

const signupPackage = CREDIT_PACKAGES.find((pkg) => pkg.id === SIGNUP_PACKAGE_ID)!
const link = 'text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

type State = 'cargando' | 'pendiente' | 'activa' | 'invalido'

/** The confirmation link of a new account («Confirm email») lands here: the account then pays package x. */
export function ConfirmAccountPage() {
  const { backend, refresh } = useSession()
  const navigate = useNavigate()
  const [state, setState] = useState<State>('cargando')
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      // An active account (the link followed after paying) just goes in; a pending one pays.
      const profile = await backend.auth.getSession()
      const next: State = profile ? 'activa' : (await backend.auth.hasLinkSession()) ? 'pendiente' : 'invalido'
      if (!cancelled) setState(next)
      if (profile) await refresh()
    })()
    return () => {
      cancelled = true
    }
  }, [backend, refresh])

  async function pay() {
    setPaying(true)
    setError(null)
    const next = await backend.auth.continueSignUp().catch(() => null)
    if (!next) {
      setError('No encontramos la cuenta por pagar. Ingresa con tu correo y contraseña para continuar.')
      setPaying(false)
      return
    }
    // The order is made on the click, not on arrival, so reloading the page leaves no extra orders.
    if (next.order.paymentUrl.startsWith('/')) navigate(next.order.paymentUrl)
    else window.location.assign(next.order.paymentUrl)
  }

  if (state === 'cargando') return <LoadingState message="Revisando el enlace…" />

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-12 sm:py-16">
      <title>Confirmar cuenta · GeoClick!</title>
      {state === 'pendiente' && (
        <>
          <h1 className="text-[28px] font-semibold text-ink">Correo confirmado</h1>
          <p className="text-sm text-ink">
            Falta un paso: paga el paquete x ({formatCredits(signupPackage.credits)} por {formatClp(signupPackage.priceClp)}) y tu
            cuenta queda activa.
          </p>
          {error && (
            <p role="alert" className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
              {error}
            </p>
          )}
          <Button size="lg" className="self-start" disabled={paying} onClick={() => void pay()}>
            {paying ? 'Abriendo el pago…' : 'Ir al pago'}
          </Button>
        </>
      )}
      {state === 'activa' && (
        <>
          <h1 className="text-[28px] font-semibold text-ink">Tu cuenta ya está activa</h1>
          <LinkButton to="/consultar" className="self-start">
            Ir a Nueva consulta
          </LinkButton>
        </>
      )}
      {state === 'invalido' && (
        <>
          <h1 className="text-[28px] font-semibold text-ink">Confirmar cuenta</h1>
          <p role="alert" className="rounded-md bg-pill-warning-bg px-3 py-2 text-sm text-pill-warning-ink">
            Este enlace venció o ya se usó.
          </p>
          <p className="text-sm text-muted">
            <Link to="/ingresar" className={link}>
              Ingresa con tu correo y contraseña
            </Link>
            : si tu correo ya está confirmado y falta el pago, te llevamos a él; si no, te reenviamos el enlace.
          </p>
        </>
      )}
    </div>
  )
}
