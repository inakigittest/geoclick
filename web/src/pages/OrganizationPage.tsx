import { useEffect, useState, type FormEvent } from 'react'
import { PackagePicker } from '../components/credits/PackagePicker'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { CREDIT_PACKAGES } from '../domain/pricing'
import type { Member, OrganizationView } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError } from '../services/contracts'
import { formatDate } from '../utils/dates'
import { formatCredits, formatInteger } from '../utils/format'

const signed = new Intl.NumberFormat('es-CL', { signDisplay: 'always' })
const control = 'h-9 rounded-md border border-control bg-surface px-2 text-sm text-ink'

function CapUse({ member, align = 'end' }: { member: Member; align?: 'start' | 'end' }) {
  if (member.monthlyCap === null) {
    return (
      <span className="num text-ink">
        {formatInteger(member.creditsThisMonth)} <span className="text-muted">· sin tope</span>
      </span>
    )
  }
  const share = member.monthlyCap === 0 ? 1 : Math.min(1, member.creditsThisMonth / member.monthlyCap)
  return (
    <span className={`flex flex-col gap-1 ${align === 'end' ? 'items-end' : 'items-start'}`}>
      <span className="num text-ink">
        {formatInteger(member.creditsThisMonth)} <span className="text-muted">de {formatInteger(member.monthlyCap)}</span>
      </span>
      <span className="h-1 w-20 overflow-hidden rounded-full bg-active" aria-hidden="true">
        <span className={`block h-full rounded-full ${share >= 1 ? 'bg-negative' : 'bg-accent'}`} style={{ width: `${share * 100}%` }} />
      </span>
    </span>
  )
}

/** CU-19: the pool, the people, what each may spend, and the purchases that fill it. */
export function OrganizationPage() {
  const { backend, refresh } = useSession()
  const [org, setOrg] = useState<OrganizationView | null>(null)
  const [assignTo, setAssignTo] = useState('')
  const [amount, setAmount] = useState('')
  const [capFor, setCapFor] = useState('')
  const [cap, setCap] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    backend.organization.get().then((view) => !cancelled && setOrg(view))
    return () => {
      cancelled = true
    }
  }, [backend])

  if (!org) return <LoadingState message="Cargando la organización…" />

  const nameOf = (id: string) => org.members.find((m) => m.id === id)?.name ?? 'una persona'
  const spentThisMonth = org.members.reduce((sum, m) => sum + m.creditsThisMonth, 0)

  /** Runs a change and reports it; true when it went through. */
  async function run(action: () => Promise<OrganizationView>, success: string): Promise<boolean> {
    setBusy(true)
    setMessage(null)
    try {
      setOrg(await action())
      setMessage({ ok: true, text: success })
      // The administrator is a member too: the sidebar balance may have moved.
      await refresh()
      return true
    } catch (caught) {
      setMessage({ ok: false, text: caught instanceof RequestRejectedError ? caught.message : 'No se pudo guardar. Intenta de nuevo.' })
      return false
    } finally {
      setBusy(false)
    }
  }

  function handleAssign(event: FormEvent) {
    event.preventDefault()
    const credits = Number(amount)
    void run(() => backend.organization.assign(assignTo, credits), `Asignaste ${formatCredits(credits)} a ${nameOf(assignTo)}.`).then(
      (done) => done && setAmount(''),
    )
  }

  function handleCap(event: FormEvent) {
    event.preventDefault()
    const value = cap.trim() === '' ? null : Number(cap)
    void run(
      () => backend.organization.setMonthlyCap(capFor, value),
      value === null ? `${nameOf(capFor)} queda sin tope mensual.` : `El tope mensual de ${nameOf(capFor)} es ahora ${formatCredits(value)}.`,
    )
  }

  return (
    <div className="flex flex-col gap-8 p-6 lg:p-8">
      <title>{`${org.name} · GeoClick!`}</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold text-ink">{org.name}</h1>
        <p className="num text-sm text-muted">
          RUT {org.rut} · {org.members.length === 1 ? '1 persona' : `${org.members.length} personas`}
        </p>
      </div>

      <dl className="grid gap-6 rounded-lg border border-line p-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted">Bolsa sin asignar</dt>
          <dd className="num whitespace-nowrap text-[28px] font-medium leading-none text-ink sm:text-[32px]">{formatCredits(org.poolCredits)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted">Gastado por el equipo este mes</dt>
          <dd className="num whitespace-nowrap text-2xl text-ink">{formatCredits(spentThisMonth)}</dd>
        </div>
      </dl>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-8">
          <section aria-labelledby="personas-titulo" className="flex flex-col gap-3">
            <h2 id="personas-titulo" className="text-base font-medium text-ink">
              Personas
            </h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  <th scope="col" className="pb-2 pr-4 text-left font-normal">Persona</th>
                  <th scope="col" className="hidden pb-2 pr-4 text-left font-normal sm:table-cell">Tipo</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Saldo</th>
                  <th scope="col" className="hidden pb-2 text-right font-normal sm:table-cell">Este mes</th>
                </tr>
              </thead>
              <tbody>
                {org.members.map((member) => (
                  <tr key={member.id} className="border-t border-rule align-top">
                    {/* max-w-0 + w-full: the column takes the free width and long e-mails end in "…". */}
                    <td className="w-full max-w-0 py-2.5 pr-4">
                      <span className="text-ink">{member.name}</span>
                      {member.role === 'admin_org' && <span className="text-muted"> · administra</span>}
                      <span className="block truncate text-[13px] text-muted" title={member.email}>
                        {member.email}
                      </span>
                      {/* On a phone the month's use travels here as a line of its own. */}
                      <span className="mt-1 block sm:hidden">
                        <CapUse member={member} align="start" />
                      </span>
                    </td>
                    <td className="hidden py-2.5 pr-4 text-ink sm:table-cell">{member.userType === 'avanzado' ? 'Avanzado' : 'Normal'}</td>
                    <td className="num py-2.5 pr-4 text-right text-ink">{formatInteger(member.balance)}</td>
                    <td className="hidden py-2.5 text-right sm:table-cell">
                      <CapUse member={member} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section aria-labelledby="bolsa-titulo" className="flex flex-col gap-3">
            <h2 id="bolsa-titulo" className="text-base font-medium text-ink">
              Movimientos de la bolsa
            </h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  <th scope="col" className="pb-2 pr-4 text-left font-normal">Fecha</th>
                  <th scope="col" className="pb-2 pr-4 text-left font-normal">Movimiento</th>
                  <th scope="col" className="pb-2 text-right font-normal">Créditos</th>
                </tr>
              </thead>
              <tbody>
                {[...org.movements].reverse().map((movement) => (
                  <tr key={movement.id} className="border-t border-rule">
                    <td className="num whitespace-nowrap py-2.5 pr-4 text-muted">{formatDate(movement.createdAt)}</td>
                    <td className="py-2.5 pr-4 text-ink">
                      {movement.type === 'compra'
                        ? `Compra · ${CREDIT_PACKAGES.find((pkg) => pkg.id === movement.packageId)?.name ?? movement.packageId}`
                        : `Asignación a ${movement.profileId ? nameOf(movement.profileId) : 'una persona'}`}
                    </td>
                    <td className={`num py-2.5 text-right ${movement.credits > 0 ? 'text-positive' : 'text-ink'}`}>{signed.format(movement.credits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <div className="flex flex-col gap-8">
          <p role="status" className={message ? `rounded-md px-3 py-2 text-sm ${message.ok ? 'bg-pill-positive-bg text-pill-positive-ink' : 'bg-pill-negative-bg text-pill-negative-ink'}` : 'sr-only'}>
            {message?.text}
          </p>

          <form onSubmit={handleAssign} className="flex flex-col gap-3 rounded-lg border border-line p-5" aria-labelledby="asignar-titulo">
            <h2 id="asignar-titulo" className="text-base font-medium text-ink">
              Asignar créditos
            </h2>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              Persona
              <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className={control} required>
                <option value="">Elige a quién</option>
                {org.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              Créditos
              <input type="number" min={1} step={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className={control} required />
            </label>
            <p className="num text-[13px] text-muted">Salen de la bolsa, que tiene {formatCredits(org.poolCredits)}.</p>
            <Button type="submit" className="self-start" disabled={busy || !assignTo || !amount}>
              Asignar
            </Button>
          </form>

          <form onSubmit={handleCap} className="flex flex-col gap-3 rounded-lg border border-line p-5" aria-labelledby="tope-titulo">
            <h2 id="tope-titulo" className="text-base font-medium text-ink">
              Tope mensual
            </h2>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              Persona
              <select
                value={capFor}
                onChange={(e) => {
                  setCapFor(e.target.value)
                  const current = org.members.find((m) => m.id === e.target.value)?.monthlyCap
                  setCap(current === null || current === undefined ? '' : String(current))
                }}
                className={control}
                required
              >
                <option value="">Elige a quién</option>
                {org.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              Créditos al mes
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                aria-describedby="tope-ayuda"
                className={control}
              />
            </label>
            <p id="tope-ayuda" className="text-[13px] text-muted">
              Vacío, sin tope. Al llegar al tope, sus consultas se bloquean hasta el mes siguiente.
            </p>
            <Button type="submit" variant="secondary" className="self-start" disabled={busy || !capFor}>
              Guardar tope
            </Button>
          </form>

          <PackagePicker
            title="Comprar para la bolsa"
            note="Pago con Khipu (transferencia); los créditos llegan a la bolsa al confirmarse el pago."
            createOrder={(packageId) => backend.organization.buyForPool(packageId)}
          />
        </div>
      </div>
    </div>
  )
}
