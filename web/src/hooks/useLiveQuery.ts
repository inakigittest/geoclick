import { useEffect, useState } from 'react'
import type { Query } from '../domain/types'
import { useSession } from './useSession'

/**
 * A query of the signed-in account, kept up to date through IEventos.
 * `undefined` while loading, `null` when the account has no such query.
 */
export function useLiveQuery(queryId: string): Query | null | undefined {
  const { backend, refresh } = useSession()
  const [loaded, setLoaded] = useState<{ id: string; query: Query | null } | null>(null)

  useEffect(() => {
    let cancelled = false
    backend.queries.getQuery(queryId).then((query) => {
      if (!cancelled) setLoaded({ id: queryId, query })
    })
    const unsubscribe = backend.events.subscribeToQuery(queryId, (query) => {
      if (cancelled) return
      setLoaded({ id: queryId, query })
      // The settlement moves credits: the balance in the sidebar must follow.
      if (query.chargedCredits !== null) void refresh()
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [backend, queryId, refresh])

  return loaded?.id === queryId ? loaded.query : undefined
}
