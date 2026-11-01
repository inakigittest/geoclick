import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { useSession } from '../hooks/useSession'
import { AuthError } from '../services/contracts'

/** Only paths inside the app, so the link cannot send anyone elsewhere. */
function safeReturn(path: string | null): string {
  return path && path.startsWith('/') && !path.startsWith('//') ? path : '/consultar'
}

const MESSAGES = {
  credenciales_invalidas: 'Correo o contraseña incorrectos.',
  cuenta_pendiente: 'Tu cuenta aún no está activa: falta confirmar el pago del paquete x. Crea la cuenta de nuevo para pagarlo.',
  sin_sesion: 'No se pudo abrir la sesión. Intenta de nuevo.',
  sin_permiso: 'Tu cuenta no tiene permiso para esto.',
}

/** CU-02. A wrong password gives an error and no session (CP-02). */
export function SignInPage() {
  const { backend, status, signIn } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destination = safeReturn(params.get('volver'))
  // Back from choosing a new password (ResetPasswordPage).
  const passwordChanged = params.get('clave') === 'actualizada'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (status === 'con_sesion' && !submitting) return <Navigate to={destination} replace />

  async function enter(emailValue: string, passwordValue: string) {
    setSubmitting(true)
    setError(null)
    try {
      await signIn(emailValue, passwordValue)
      navigate(destination, { replace: true })
    } catch (caught) {
      setError(caught instanceof AuthError ? MESSAGES[caught.reason] : MESSAGES.sin_sesion)
      setSubmitting(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void enter(email, password)
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-8 px-4 py-12 sm:py-16">
      <title>Ingresar · GeoClick!</title>
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] font-semibold text-ink">Ingresar</h1>
        <p className="text-sm text-muted">
          ¿No tienes cuenta?{' '}
          <Link to="/crear-cuenta" className="text-ink underline decoration-control underline-offset-4 hover:decoration-ink">
            Crea una con 100 créditos
          </Link>
          .
        </p>
      </div>

      {passwordChanged && (
        <p role="status" className="rounded-md bg-pill-positive-bg px-3 py-2 text-sm text-pill-positive-ink">
          Guardamos tu contraseña nueva. Ingresa con ella.
        </p>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Field
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && (
          <p role="alert" className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" disabled={submitting || !email || !password}>
          {submitting ? 'Ingresando…' : 'Ingresar'}
        </Button>
        <Link to="/recuperar-clave" className="self-start text-sm text-ink underline decoration-control underline-offset-4 hover:decoration-ink">
          ¿Olvidaste tu contraseña?
        </Link>
      </form>

      {backend.samples && (
        <section aria-labelledby="ejemplo-titulo" className="flex flex-col gap-3 rounded-lg border border-pill-warning-line bg-pill-warning-bg p-4">
          <div>
            <h2 id="ejemplo-titulo" className="text-sm font-medium text-pill-warning-ink">
              Cuentas de ejemplo
            </h2>
            <p className="text-[13px] text-pill-warning-ink">
              Mientras la plataforma use datos de ejemplo. Contraseña: <span className="font-medium">{backend.samples.password}</span>
            </p>
          </div>
          <ul className="flex flex-col gap-2">
            {backend.samples.accounts.map((account) => (
              <li key={account.email}>
                <button
                  type="button"
                  onClick={() => void enter(account.email, backend.samples!.password)}
                  className="flex w-full flex-col items-start rounded-md border border-control bg-surface px-3 py-2 text-left hover:border-ink"
                >
                  <span className="text-sm font-medium text-ink">Entrar como {account.name}</span>
                  <span className="text-[13px] text-muted">{account.description}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
