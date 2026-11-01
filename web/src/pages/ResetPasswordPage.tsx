import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { LoadingState } from '../components/ui/LoadingState'
import { MIN_PASSWORD_LENGTH } from '../domain/signup'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError } from '../services/contracts'

const link = 'text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

/** Step 2 of a forgotten password: the e-mail's link opens this page to choose the new one. */
export function ResetPasswordPage() {
  const { backend, refresh } = useSession()
  const navigate = useNavigate()
  const [valid, setValid] = useState<boolean | null>(null)
  const [password, setPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let cancelled = false
    backend.auth.hasRecoverySession().then((ok) => {
      if (!cancelled) setValid(ok)
    })
    return () => {
      cancelled = true
    }
  }, [backend])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (password !== repeated) {
      setError('Las dos contraseñas no coinciden.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await backend.auth.updatePassword(password)
      await refresh()
      navigate('/ingresar?clave=actualizada', { replace: true })
    } catch (caught) {
      setError(caught instanceof RequestRejectedError ? caught.message : 'El enlace venció mientras tanto. Pide uno nuevo.')
      setSubmitting(false)
    }
  }

  if (valid === null) return <LoadingState message="Revisando el enlace…" />

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-8 px-4 py-12 sm:py-16">
      <title>Contraseña nueva · GeoClick!</title>
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] font-semibold text-ink">Contraseña nueva</h1>
        {valid && <p className="text-sm text-muted">Elige la contraseña con la que vas a ingresar desde ahora.</p>}
      </div>

      {valid ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <Field
            label="Contraseña nueva"
            type="password"
            autoComplete="new-password"
            hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <Field
            label="Repite la contraseña"
            type="password"
            autoComplete="new-password"
            value={repeated}
            onChange={(e) => setRepeated(e.target.value)}
            required
          />
          {error && (
            <p role="alert" className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" disabled={submitting || !password || !repeated}>
            {submitting ? 'Guardando…' : 'Guardar contraseña'}
          </Button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <p role="alert" className="rounded-md bg-pill-warning-bg px-3 py-2 text-sm text-pill-warning-ink">
            Este enlace venció o ya se usó. Los enlaces para cambiar la contraseña duran una hora y sirven una vez.
          </p>
          <p className="text-sm text-muted">
            <Link to="/recuperar-clave" className={link}>
              Pide un enlace nuevo
            </Link>
            .
          </p>
        </div>
      )}
    </div>
  )
}
