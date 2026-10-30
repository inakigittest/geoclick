import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Profile } from '../domain/types'
import { createBackend, type Backend } from '../services'

type SessionStatus = 'cargando' | 'sin_sesion' | 'con_sesion'

interface SessionContextValue {
  backend: Backend
  status: SessionStatus
  profile: Profile | null
  balance: number | null
  /** Re-reads the session, profile and balance, e.g. after a purchase or a query. */
  refresh: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)

/**
 * Who is signed in and their balance. With mock data the session lives in the
 * mock server; with the real backend it will come from Supabase Auth.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [backend] = useState(createBackend)
  const [state, setState] = useState<{ status: SessionStatus; profile: Profile | null; balance: number | null }>({
    status: 'cargando',
    profile: null,
    balance: null,
  })

  const load = useCallback(async () => {
    const profile = await backend.auth.getSession()
    const balance = profile ? await backend.credits.getBalance() : null
    return { status: (profile ? 'con_sesion' : 'sin_sesion') as SessionStatus, profile, balance }
  }, [backend])

  const refresh = useCallback(async () => setState(await load()), [load])

  useEffect(() => {
    let cancelled = false
    load().then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [load])

  const signIn = useCallback(
    async (email: string, password: string) => {
      await backend.auth.signIn(email, password)
      await refresh()
    },
    [backend, refresh],
  )

  const signOut = useCallback(async () => {
    await backend.auth.signOut()
    await refresh()
  }, [backend, refresh])

  const value = useMemo(() => ({ backend, ...state, refresh, signIn, signOut }), [backend, state, refresh, signIn, signOut])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext)
  if (!context) {
    throw new Error('useSession must be used within a SessionProvider')
  }
  return context
}
