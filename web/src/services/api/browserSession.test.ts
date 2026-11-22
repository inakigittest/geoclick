import { describe, expect, it } from 'vitest'
import { createBrowserSession, forgetStoredSession } from './browserSession'

/** An in-memory Storage, like one tab's sessionStorage. */
function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, String(v)),
    removeItem: (k) => void items.delete(k),
    clear: () => items.clear(),
  }
}

/** The browser's open tabs: what one tab posts reaches the others, a little later, as with BroadcastChannel. */
function browser() {
  const tabs: ((data: unknown) => void)[] = []
  return {
    channel() {
      const listeners: ((event: { data: never }) => void)[] = []
      const self = (data: unknown) => listeners.forEach((listener) => listener({ data: data as never }))
      tabs.push(self)
      return {
        postMessage: (data: unknown) => tabs.filter((tab) => tab !== self).forEach((tab) => setTimeout(() => tab(data), 0)),
        addEventListener: (_: 'message', listener: (event: { data: never }) => void) => void listeners.push(listener),
      }
    },
  }
}

const KEY = 'sb-abc-auth-token'

describe('browser session (step 9.1)', () => {
  it('a new tab gets the session of an open tab', async () => {
    const site = browser()
    const first = createBrowserSession({ storage: memoryStorage(), channel: site.channel(), waitMs: 50 })
    await first.setItem(KEY, 'token-1')

    const second = createBrowserSession({ storage: memoryStorage(), channel: site.channel(), waitMs: 50 })
    expect(await second.getItem(KEY)).toBe('token-1')
  })

  it('a browser opened again has no session', async () => {
    const before = browser()
    await createBrowserSession({ storage: memoryStorage(), channel: before.channel(), waitMs: 20 }).setItem(KEY, 'token-1')

    const after = browser()
    const tab = createBrowserSession({ storage: memoryStorage(), channel: after.channel(), waitMs: 20 })
    expect(await tab.getItem(KEY)).toBeNull()
  })

  it('a reload keeps the tab’s own session without asking', async () => {
    const storage = memoryStorage()
    await createBrowserSession({ storage, channel: browser().channel(), waitMs: 20 }).setItem(KEY, 'token-1')

    const reloaded = createBrowserSession({ storage, channel: browser().channel(), waitMs: 10_000 })
    expect(await reloaded.getItem(KEY)).toBe('token-1')
  })

  it('a refreshed token and signing out reach every open tab', async () => {
    const site = browser()
    const first = createBrowserSession({ storage: memoryStorage(), channel: site.channel(), waitMs: 20 })
    const second = createBrowserSession({ storage: memoryStorage(), channel: site.channel(), waitMs: 20 })
    await first.setItem(KEY, 'token-2')
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(await second.getItem(KEY)).toBe('token-2')

    await second.removeItem(KEY)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(await first.getItem(KEY)).toBeNull()
  })

  it('works in one tab without BroadcastChannel', async () => {
    const tab = createBrowserSession({ storage: memoryStorage(), channel: null })
    await tab.setItem(KEY, 'token-1')
    expect(await tab.getItem(KEY)).toBe('token-1')
  })

  it('forgets the session supabase-js kept in localStorage', () => {
    const local = memoryStorage()
    local.setItem('sb-abc-auth-token', 'old')
    local.setItem('sb-abc-auth-token-code-verifier', 'old')
    local.setItem('geoclick:vista', 'kept')
    forgetStoredSession(local)
    expect(local.length).toBe(1)
    expect(local.getItem('geoclick:vista')).toBe('kept')
  })
})
