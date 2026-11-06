import { useEffect, useId, useState, type FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { normalize } from '../domain/places'
import type { AccountStatus, AccountSummary } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError } from '../services/contracts'
import { formatDate } from '../utils/dates'
import { formatCredits } from '../utils/format'

const STATUS: Record<AccountStatus, { label: string; className: string }> = {
  activa: { label: 'Activa', className: 'bg-pill-positive-bg text-pill-positive-ink' },
  suspendida: { label: 'Suspendida', className: 'bg-pill-negative-bg text-pill-negative-ink' },
  pendiente_pago: { label: 'Pendiente de pago', className: 'bg-pill-warning-bg text-pill-warning-ink' },
}

type Filter = 'todas' | AccountStatus
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'todas', label: 'Todas' },
  { value: 'activa', label: 'Activas' },
  { value: 'suspendida', label: 'Suspendidas' },
  { value: 'pendiente_pago', label: 'Pendientes de pago' },
]

function kindOf(account: AccountSummary): string {
  const type = account.userType === 'avanzado' ? 'avanzado' : 'normal'
  if (account.accountType === 'organizacion') return `Organización${account.organization ? ` ${account.organization}` : ''} · ${type}`
  return `Persona · ${type}`
}

/** Why an account has no action: only active and suspended accounts change, and never an admin's. */
function noActionReason(account: AccountSummary, myId: string | undefined): string | null {
  if (account.id === myId) return 'Tu cuenta'
  if (account.role === 'admin') return 'Administrador'
  if (account.status === 'pendiente_pago') return 'Se activa al pagar el paquete x'
  return null
}

function AccountRow({ account, myId, onChanged }: { account: AccountSummary; myId: string | undefined; onChanged: (account: AccountSummary, text: string) => void }) {
  const { backend } = useSession()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const suspending = account.status === 'activa'
  const blocked = noActionReason(account, myId)
  const { label, className } = STATUS[account.status]

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const saved = await backend.admin.setAccountStatus(account.id, suspending ? 'suspendida' : 'activa', reason)
      setOpen(false)
      setReason('')
      onChanged(saved, suspending ? `Suspendiste la cuenta de ${account.name}.` : `Reactivaste la cuenta de ${account.name}.`)
    } catch (caught) {
      setError(caught instanceof RequestRejectedError ? caught.message : 'No se pudo guardar. Intenta de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-col gap-3 border-t border-rule py-4">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_10.5rem_15rem] lg:grid-cols-[minmax(0,1fr)_12rem_16rem] sm:items-center">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{account.name}</p>
          <p className="truncate text-[13px] text-muted" title={account.email}>
            {account.email}
          </p>
          <p className="text-[13px] text-muted">{kindOf(account)}</p>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-[13px] sm:grid-cols-1 sm:gap-0.5">
          <div className="flex flex-col sm:flex-row sm:gap-1">
            <dt className="text-muted">Saldo</dt>
            <dd className="num text-ink">{formatCredits(account.balance)}</dd>
          </div>
          <div className="flex flex-col sm:flex-row sm:gap-1">
            <dt className="text-muted">Consultas</dt>
            <dd className="num text-ink">{account.queries}</dd>
          </div>
          <div className="flex flex-col sm:flex-row sm:gap-1">
            <dt className="text-muted">Última</dt>
            <dd className="num text-ink">{account.lastQueryAt ? formatDate(account.lastQueryAt) : '—'}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center gap-3 sm:justify-end">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>{label}</span>
          {blocked ? (
            <span className="text-[13px] text-muted">{blocked}</span>
          ) : (
            <Button
              variant="secondary"
              aria-expanded={open}
              aria-controls={`${id}-form`}
              onClick={() => {
                setOpen((value) => !value)
                setError(null)
              }}
            >
              {suspending ? 'Suspender' : 'Reactivar'}
            </Button>
          )}
        </div>
      </div>
      {account.lastChange && (
        <p className="text-[13px] text-muted">
          {account.status === 'suspendida' ? 'Suspendida' : 'Reactivada'} el {formatDate(account.lastChange.at)}: {account.lastChange.reason}
        </p>
      )}
      {open && (
        <form id={`${id}-form`} onSubmit={submit} className="flex flex-col gap-2 rounded-md bg-raised p-3" noValidate>
          <label htmlFor={`${id}-motivo`} className="text-sm font-medium text-ink">
            {suspending ? 'Motivo de la suspensión' : 'Motivo de la reactivación'}
          </label>
          <p id={`${id}-ayuda`} className="text-[13px] text-muted">
            {suspending
              ? 'La persona no podrá ingresar ni consultar hasta que la reactives. Conserva sus créditos y su historial.'
              : 'La persona vuelve a ingresar y consultar con sus créditos de siempre.'}
          </p>
          <textarea
            id={`${id}-motivo`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            required
            aria-describedby={`${id}-ayuda${error ? ` ${id}-error` : ''}`}
            aria-invalid={error ? true : undefined}
            className={`rounded-md border bg-surface px-3 py-2 text-sm text-ink ${error ? 'border-negative' : 'border-control'}`}
          />
          {error && (
            <p id={`${id}-error`} className="text-[13px] text-negative">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {suspending ? 'Confirmar suspensión' : 'Confirmar reactivación'}
            </Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </li>
  )
}

/** Step 8.2, admin only: every account, to suspend or reactivate it with a reason. */
export function AccountsPage() {
  const { backend, profile } = useSession()
  const [accounts, setAccounts] = useState<AccountSummary[] | null>(null)
  const [filter, setFilter] = useState<Filter>('todas')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    backend.admin
      .accounts()
      .then((list) => !cancelled && setAccounts(list))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [backend])

  if (failed) {
    return (
      <div className="p-6 lg:p-8">
        <p role="alert" className="text-sm text-negative">
          No se pudieron cargar las cuentas. Recarga la página para intentar de nuevo.
        </p>
      </div>
    )
  }
  if (!accounts) return <LoadingState message="Cargando las cuentas…" />

  const words = normalize(query)
  const shown = accounts.filter(
    (a) => (filter === 'todas' || a.status === filter) && (!words || normalize(`${a.name} ${a.email} ${a.organization ?? ''}`).includes(words)),
  )

  function changed(account: AccountSummary, text: string) {
    setAccounts((current) => current?.map((item) => (item.id === account.id ? account : item)) ?? null)
    setNotice(text)
  }

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <title>Cuentas · GeoClick!</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold text-ink">Cuentas</h1>
        <p className="text-sm text-muted">
          Suspende o reactiva una cuenta con su motivo. Una cuenta suspendida no ingresa ni consulta, y conserva sus créditos y su
          historial.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="radiogroup" aria-label="Qué cuentas mostrar" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const count = f.value === 'todas' ? accounts.length : accounts.filter((a) => a.status === f.value).length
            const active = f.value === filter
            return (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setFilter(f.value)}
                className={`h-9 rounded-md border px-3 text-sm ${active ? 'border-ink bg-ink text-surface' : 'border-control bg-surface text-ink hover:border-ink'}`}
              >
                {f.label} ({count})
              </button>
            )
          })}
        </div>
        <label className="flex flex-col gap-1 text-sm text-ink sm:w-80 sm:shrink-0">
          <span className="sr-only">Buscar por nombre, correo u organización</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, correo u organización"
            className="h-9 rounded-md border border-control bg-surface px-3 text-sm placeholder:text-muted"
          />
        </label>
      </div>

      <p role="status" className={notice ? 'rounded-md bg-pill-positive-bg px-3 py-2 text-sm text-pill-positive-ink' : 'sr-only'}>
        {notice}
      </p>

      {shown.length ? (
        <ul aria-label="Cuentas" className="flex flex-col border-b border-rule">
          {shown.map((account) => (
            <AccountRow key={account.id} account={account} myId={profile?.id} onChanged={changed} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Ninguna cuenta coincide con la búsqueda.</p>
      )}
    </div>
  )
}
