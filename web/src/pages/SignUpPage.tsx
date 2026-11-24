import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { TestPaymentNotice } from '../components/credits/TestPaymentNotice'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { AREA_LIMIT_KM2, CREDIT_PACKAGES, DOUBLE_PRICE_ABOVE_KM2, SIGNUP_PACKAGE_ID } from '../domain/pricing'
import { MIN_PASSWORD_LENGTH, validateSignUp, type SignUpField, type SignUpInput } from '../domain/signup'
import type { AccountType, UserType } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError, SignUpRejectedError } from '../services/contracts'
import { formatClp, formatCredits } from '../utils/format'

interface Choice<T extends string> {
  value: T
  label: string
  description: string
}

function ChoiceGroup<T extends string>({ legend, name, options, value, onChange }: {
  legend: string
  name: string
  options: Choice<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-base font-medium text-ink">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex cursor-pointer gap-3 rounded-lg border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
              value === option.value ? 'border-ink bg-raised' : 'border-control bg-surface hover:border-ink'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="mt-1 self-start accent-accent"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-ink">{option.label}</span>
              <span className="text-[13px] text-muted">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const ACCOUNT_TYPES: Choice<AccountType>[] = [
  { value: 'persona', label: 'Persona', description: 'Para ti. Pagas con tarjeta (Flow).' },
  {
    value: 'organizacion',
    label: 'Organización',
    description: 'Una bolsa de créditos que repartes entre tu equipo. Pide RUT; pagas por transferencia (Khipu).',
  },
]

const USER_TYPES: Choice<UserType>[] = [
  { value: 'normal', label: 'Normal', description: `Áreas de hasta ${AREA_LIMIT_KM2.normal} km².` },
  {
    value: 'avanzado',
    label: 'Avanzado',
    description: `Áreas de hasta ${AREA_LIMIT_KM2.avanzado} km²; sobre ${DOUBLE_PRICE_ABOVE_KM2} km² cada servicio cuesta el doble.`,
  },
]

const signupPackage = CREDIT_PACKAGES.find((pkg) => pkg.id === SIGNUP_PACKAGE_ID)!

/** CU-01, CU-12, CU-13 and CU-14: the account is created with the purchase of package x. */
export function SignUpPage() {
  const { backend } = useSession()
  const navigate = useNavigate()
  const [input, setInput] = useState<SignUpInput>({
    accountType: 'persona',
    userType: 'normal',
    name: '',
    email: '',
    password: '',
    organizationName: '',
    rut: '',
  })
  const [errors, setErrors] = useState<Partial<Record<SignUpField, string>>>({})
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  // With «Confirm email» on, the account waits for its link before paying.
  const [checkEmail, setCheckEmail] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const isOrganization = input.accountType === 'organizacion'

  const set = <K extends keyof SignUpInput>(key: K) => (value: SignUpInput[K]) => setInput((current) => ({ ...current, [key]: value }))

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFailure(null)
    const issues = validateSignUp(input)
    setErrors(Object.fromEntries(issues.map((issue) => [issue.field, issue.message])))
    if (issues.length > 0) return

    setSubmitting(true)
    try {
      const outcome = await backend.auth.signUp(input)
      if ('checkEmail' in outcome) {
        setCheckEmail(true)
        setSubmitting(false)
        return
      }
      // The simulator lives in the app; a real gateway is another site.
      if (outcome.order.paymentUrl.startsWith('/')) navigate(outcome.order.paymentUrl)
      else window.location.assign(outcome.order.paymentUrl)
    } catch (caught) {
      if (caught instanceof SignUpRejectedError) {
        setErrors(Object.fromEntries(caught.issues.map((issue) => [issue.field, issue.message])))
      } else if (caught instanceof RequestRejectedError) {
        setFailure(caught.message)
      } else {
        setFailure('No se pudo crear la cuenta. Intenta de nuevo en un momento.')
      }
      setSubmitting(false)
    }
  }

  async function resend() {
    try {
      await backend.auth.resendConfirmation(input.email)
      setNotice('Te lo reenviamos. Revisa también la carpeta de spam.')
    } catch (caught) {
      setNotice(caught instanceof RequestRejectedError ? caught.message : 'No se pudo reenviar. Intenta de nuevo.')
    }
  }

  if (checkEmail) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-12 sm:py-16">
        <title>Revisa tu correo · GeoClick!</title>
        <h1 className="text-[28px] font-semibold text-ink">Revisa tu correo</h1>
        <p className="text-sm text-ink">
          Te enviamos un enlace a <span className="font-medium">{input.email.trim()}</span> para confirmar que es tuyo. Ábrelo y
          luego paga el paquete x: con eso tu cuenta queda activa con sus {formatCredits(signupPackage.credits)}.
        </p>
        <p className="text-sm text-muted">¿No llegó? Revisa la carpeta de spam o pide otro.</p>
        <Button type="button" variant="secondary" className="self-start" onClick={() => void resend()}>
          Reenviar el enlace
        </Button>
        <p role="status" className={notice ? 'rounded-md bg-pill-positive-bg px-3 py-2 text-sm text-pill-positive-ink' : 'sr-only'}>
          {notice}
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-12 sm:py-16">
      <title>Crear cuenta · GeoClick!</title>
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] font-semibold text-ink">Crear cuenta</h1>
        <p className="text-sm text-muted">
          Incluye {formatCredits(signupPackage.credits)} por {formatClp(signupPackage.priceClp)}, que no vencen. ¿Ya tienes cuenta?{' '}
          <Link to="/ingresar" className="text-ink underline decoration-control underline-offset-4 hover:decoration-ink">
            Ingresa
          </Link>
          .
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-8" noValidate>
        <ChoiceGroup legend="Tipo de cuenta" name="tipo-cuenta" options={ACCOUNT_TYPES} value={input.accountType} onChange={set('accountType')} />
        <ChoiceGroup legend="Tipo de usuario" name="tipo-usuario" options={USER_TYPES} value={input.userType} onChange={set('userType')} />

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 text-base font-medium text-ink">Tus datos</legend>
          {isOrganization && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Nombre de la organización"
                autoComplete="organization"
                value={input.organizationName}
                onChange={(e) => set('organizationName')(e.target.value)}
                error={errors.organizationName}
              />
              <Field
                label="RUT de la organización"
                inputMode="text"
                placeholder="76.123.456-7"
                value={input.rut}
                onChange={(e) => set('rut')(e.target.value)}
                error={errors.rut}
              />
            </div>
          )}
          <Field label="Nombre" autoComplete="name" value={input.name} onChange={(e) => set('name')(e.target.value)} error={errors.name} />
          <Field
            label="Correo"
            type="email"
            autoComplete="email"
            value={input.email}
            onChange={(e) => set('email')(e.target.value)}
            error={errors.email}
          />
          <Field
            label="Contraseña"
            type="password"
            autoComplete="new-password"
            hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
            value={input.password}
            onChange={(e) => set('password')(e.target.value)}
            error={errors.password}
          />
        </fieldset>

        <section aria-labelledby="pago-titulo" className="flex flex-col gap-4 border-t border-line pt-6">
          <h2 id="pago-titulo" className="sr-only">
            Pago
          </h2>
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ink">
                {signupPackage.name} · {formatCredits(signupPackage.credits)}
              </p>
              <p className="text-[13px] text-muted">
                Pago con {isOrganization ? 'Khipu (transferencia)' : 'Flow (tarjeta)'}. La cuenta se activa al confirmarse el pago; si no
                pagas en 15 minutos, la orden se anula.
              </p>
            </div>
            <span className="num shrink-0 text-[28px] font-medium leading-none text-ink">{formatClp(signupPackage.priceClp)}</span>
          </div>
          <TestPaymentNotice gateways={[isOrganization ? 'khipu' : 'flow']} />
          {failure && (
            <p role="alert" className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
              {failure}
            </p>
          )}
          {Object.keys(errors).length > 0 && (
            <p role="alert" className="text-sm text-negative">
              Revisa los campos marcados.
            </p>
          )}
          <Button type="submit" size="lg" disabled={submitting}>
            {submitting ? 'Preparando el pago…' : `Continuar al pago de ${formatClp(signupPackage.priceClp)}`}
          </Button>
        </section>
      </form>
    </div>
  )
}
