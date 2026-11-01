import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError } from '../services/contracts'

const link = 'text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

/** Step 1 of a forgotten password: the e-mail gets a link to choose a new one. */
export function RecoverPasswordPage() {
  const { backend } = useSession()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await backend.auth.requestPasswordReset(email)
      setSent(true)
    } catch (caught) {
      setError(caught instanceof RequestRejectedError ? caught.message : 'No se pudo enviar el enlace. Intenta de nuevo.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-8 px-4 py-12 sm:py-16">
      <title>Recuperar contraseña · GeoClick!</title>
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] font-semibold text-ink">Recuperar contraseña</h1>
        <p className="text-sm text-muted">Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.</p>
      </div>

      {sent ? (
        <div role="status" className="flex flex-col gap-2 rounded-md bg-pill-positive-bg px-4 py-3 text-sm text-pill-positive-ink">
          <p>
            Si hay una cuenta con <span className="font-medium">{email.trim()}</span>, te llegará un correo con el enlace. Dura una hora;
            revisa también la carpeta de spam.
          </p>
          {backend.samples && (
            // The sample data sends no e-mail: its link is here.
            <Link to="/restablecer-clave" className={link}>
              Abrir el enlace del correo (datos de ejemplo)
            </Link>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <Field label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          {error && (
            <p role="alert" className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" disabled={submitting || !email.trim()}>
            {submitting ? 'Enviando…' : 'Enviar enlace'}
          </Button>
        </form>
      )}

      <p className="text-sm text-muted">
        ¿La recordaste?{' '}
        <Link to="/ingresar" className={link}>
          Volver a Ingresar
        </Link>
        .
      </p>
    </div>
  )
}
