import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Profile, Role } from '../domain/types'
import { createBackend, type Backend } from '../services'

interface SessionContextValue {
  backend: Backend
  profile: Profile | null
  balance: number | null
  /** Re-reads profile and balance, e.g. after a purchase or a query. */
  refresh: () => Promise<void>
  /** Mock data only: which sample account is shown. */
  mockRole: Role
  setMockRole: (role: Role) => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

/**
 * Holds who is signed in and their balance. With mock data the account can be
 * switched between the sample roles so every screen can be reviewed; with the
 * real backend this will come from Supabase Auth (step 1.5 and objective 2).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [mockRole, setMockRole] = useState<Role>('usuario')
  const backend = useMemo(() => createBackend(mockRole), [mockRole])
  const [loaded, setLoaded] = useState<{ backend: Backend; profile: Profile; balance: number } | null>(null)

  const load = useCallback(
    () => Promise.all([backend.auth.getProfile(), backend.credits.getBalance()]),
    [backend],
  )

  const refresh = useCallback(async () => {
    const [profile, balance] = await load()
    setLoaded({ backend, profile, balance })
  }, [backend, load])

  useEffect(() => {
    let cancelled = false
    load().then(([profile, balance]) => {
      // A slow answer for an account that was already switched away is dropped.
      if (!cancelled) setLoaded({ backend, profile, balance })
    })
    return () => {
      cancelled = true
    }
  }, [backend, load])

  // Values from the previous account are hidden while the new one loads.
  const current = loaded?.backend === backend ? loaded : null

  const value = useMemo(
    () => ({
      backend,
      profile: current?.profile ?? null,
      balance: current?.balance ?? null,
      refresh,
      mockRole,
      setMockRole,
    }),
    [backend, current, refresh, mockRole],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext)
  if (!context) {
    throw new Error('useSession must be used within a SessionProvider')
  }
  return context
}
