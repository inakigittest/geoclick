import type { ReactNode } from 'react'
import type { Role } from '../../domain/types'
import { useSession } from '../../hooks/useSession'

interface RequireRoleProps {
  roles: Role[]
  children: ReactNode
}

/**
 * Hides screens a role cannot use. This is only the interface: the real
 * barrier is RLS in Supabase and the API (CP-11, CP-13).
 */
export function RequireRole({ roles, children }: RequireRoleProps) {
  const { profile } = useSession()

  if (!profile) {
    return <div className="p-6 lg:p-8" aria-busy="true" />
  }

  if (!roles.includes(profile.role)) {
    return (
      <div className="flex flex-col gap-1 p-6 lg:p-8">
        <title>Sin acceso · GeoClick!</title>
        <h1 className="text-[22px] font-semibold text-ink">Sin acceso</h1>
        <p className="text-sm text-muted">Tu cuenta no tiene permiso para ver esta sección.</p>
      </div>
    )
  }

  return children
}
