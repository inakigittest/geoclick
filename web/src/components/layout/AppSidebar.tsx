import { ChatBubbleQuestion, Clock, Coins, Database, Group, HeadsetHelp, LogOut, Map as MapIcon, StatsReport, UserCircle } from 'iconoir-react'
import { useId, type ComponentType, type SVGProps } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { AREA_LIMIT_KM2 } from '../../domain/pricing'
import type { Profile, Role } from '../../domain/types'
import { useSession } from '../../hooks/useSession'
import { isMockData } from '../../services'
import { formatCredits, formatInteger } from '../../utils/format'
import { BrandMark } from './BrandMark'

interface NavItem {
  label: string
  to: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

interface NavGroup {
  label?: string
  roles?: Role[]
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { label: 'Nueva consulta', to: '/consultar', icon: MapIcon },
      { label: 'Historial', to: '/historial', icon: Clock },
      { label: 'Créditos', to: '/creditos', icon: Coins },
    ],
  },
  {
    label: 'Organización',
    roles: ['admin_org'],
    items: [{ label: 'Usuarios y créditos', to: '/organizacion', icon: Group }],
  },
  {
    label: 'Administración',
    roles: ['admin'],
    items: [
      { label: 'Catálogo', to: '/admin/catalogo', icon: Database },
      { label: 'Estadísticas', to: '/admin/estadisticas', icon: StatsReport },
      { label: 'Incidencias', to: '/admin/incidencias', icon: HeadsetHelp },
      { label: 'Cuentas', to: '/admin/cuentas', icon: UserCircle },
    ],
  },
]

const ROLE_LABELS: Record<Role, string> = {
  usuario: 'Usuario',
  admin_org: 'Admin. de organización',
  admin: 'Admin. de GeoClick!',
}

function navLinkClass({ isActive }: { isActive: boolean }) {
  return [
    'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors',
    // White like the sheet, so the current screen reads clearly over the relief.
    isActive ? 'bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]' : 'text-muted hover:bg-surface/70 hover:text-ink',
  ].join(' ')
}

function AccountScope({ profile, balance }: { profile: Profile | null; balance: number | null }) {
  if (!profile || balance === null) {
    return (
      <div className="flex flex-col gap-2" aria-hidden="true">
        <span className="h-4 w-32 rounded bg-active" />
        <span className="h-6 w-24 rounded bg-active" />
      </div>
    )
  }

  const scope = profile.organizationName ?? 'Cuenta personal'
  const userType = `${profile.userType === 'avanzado' ? 'Avanzado' : 'Normal'} · hasta ${AREA_LIMIT_KM2[profile.userType]} km²`
  const capShare = profile.monthlyCap ? Math.min(1, profile.creditsThisMonth / profile.monthlyCap) : 0

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="truncate text-sm font-medium text-ink">{scope}</p>
        <p className="text-xs text-muted">{userType}</p>
      </div>
      <Link to="/creditos" className="group flex flex-col rounded-md py-1">
        <span className="text-xs text-muted">Saldo</span>
        <span className="num text-xl font-medium text-ink group-hover:text-accent-strong">{formatCredits(balance)}</span>
      </Link>
      {profile.monthlyCap && (
        <div className="flex flex-col gap-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-active">
            <div className="h-full rounded-full bg-accent" style={{ width: `${capShare * 100}%` }} />
          </div>
          <p className="num text-xs text-muted">
            Este mes {formatInteger(profile.creditsThisMonth)} de {formatInteger(profile.monthlyCap)} (tope)
          </p>
        </div>
      )}
    </div>
  )
}

interface AppSidebarProps {
  /** Called after a link is followed, so the phone menu can close. */
  onNavigate?: () => void
}

export function AppSidebar({ onNavigate }: AppSidebarProps) {
  const { backend, profile, balance, signIn, signOut } = useSession()
  const navigate = useNavigate()
  // The sidebar renders twice (desktop column and phone menu), so ids must be unique.
  const mockRoleId = useId()
  const samples = backend.samples
  const currentSample = samples?.accounts.find((account) => account.email === profile?.email)

  async function handleSignOut() {
    onNavigate?.()
    // Leave the app first; signed out inside it, the guard would send the person to sign in again.
    navigate('/')
    await signOut()
  }
  const visibleGroups = NAV_GROUPS.filter((group) => !group.roles || (profile && group.roles.includes(profile.role)))

  return (
    <div className="flex h-full flex-col gap-6 px-3 py-4">
      <Link to="/consultar" onClick={onNavigate} className="px-2.5" aria-label="GeoClick!, nueva consulta">
        <BrandMark />
      </Link>

      <div className="px-2.5">
        <AccountScope profile={profile} balance={balance} />
      </div>

      <nav aria-label="Principal" className="flex flex-col gap-5">
        {visibleGroups.map((group) => (
          <div key={group.label ?? 'principal'} className="flex flex-col gap-0.5">
            {group.label && <p className="mb-1 px-2.5 text-xs text-muted">{group.label}</p>}
            {group.items.map(({ label, to, icon: Icon }) => (
              <NavLink key={to} to={to} className={navLinkClass} onClick={onNavigate}>
                <Icon width={16} height={16} strokeWidth={1.6} aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-3">
        <NavLink to="/soporte" className={navLinkClass} onClick={onNavigate}>
          <ChatBubbleQuestion width={16} height={16} strokeWidth={1.6} aria-hidden="true" />
          Soporte
        </NavLink>

        {isMockData && samples && (
          <div className="flex flex-col gap-1.5 rounded-md border border-pill-warning-line bg-pill-warning-bg p-2.5">
            <label htmlFor={mockRoleId} className="text-xs text-pill-warning-ink">
              Datos de ejemplo · ver como
            </label>
            <select
              id={mockRoleId}
              value={currentSample?.email ?? ''}
              onChange={(event) => void signIn(event.target.value, samples.password)}
              className="h-8 rounded-md border border-control bg-surface px-2 text-sm text-ink"
            >
              {!currentSample && <option value="">Cuenta nueva</option>}
              {samples.accounts.map((account) => (
                <option key={account.email} value={account.email}>
                  {ROLE_LABELS[account.role]}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-2.5 px-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-medium text-accent-strong" aria-hidden="true">
            {profile?.name.charAt(0) ?? ''}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-ink">{profile?.name ?? 'Cargando…'}</p>
            {/* Sample accounts are named after their role; the role then goes unsaid. */}
            {profile && profile.name !== ROLE_LABELS[profile.role] && <p className="truncate text-xs text-muted">{ROLE_LABELS[profile.role]}</p>}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-md p-1.5 text-muted hover:bg-raised hover:text-ink"
            aria-label="Cerrar sesión"
          >
            <LogOut width={16} height={16} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
