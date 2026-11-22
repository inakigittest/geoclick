/**
 * Step 9.1: the Supabase session lasts as long as the browser is open, not until "Salir".
 *
 * Each tab keeps its copy in sessionStorage, which survives a reload (F5, Ctrl+F5) but not closing the
 * browser. Every write goes to the other open tabs over a BroadcastChannel, and a tab opened without a
 * copy asks the open ones for theirs, so a new tab is still signed in while another tab is open.
 */

/** What supabase-js needs from its `auth.storage`. */
export interface AuthStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

type Message =
  | { type: 'ask' }
  | { type: 'copy'; items: Record<string, string> }
  | { type: 'set'; key: string; value: string }
  | { type: 'remove'; key: string }

interface Channel {
  postMessage(message: Message): void
  addEventListener(type: 'message', listener: (event: { data: Message }) => void): void
}

export interface BrowserSessionOptions {
  /** This tab's storage; sessionStorage in the browser. */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
  /** Shared with the other tabs of the site; null when the browser has no BroadcastChannel. */
  channel: Channel | null
  /** How long a new tab waits for an open tab to answer, in ms. */
  waitMs?: number
}

const PREFIX = 'geoclick:auth:'

export function createBrowserSession({ storage, channel, waitMs = 150 }: BrowserSessionOptions): AuthStorage {
  const own = () => {
    const items: Record<string, string> = {}
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i)
      if (name?.startsWith(PREFIX)) items[name.slice(PREFIX.length)] = storage.getItem(name) ?? ''
    }
    return items
  }

  let ready: Promise<void> = Promise.resolve()
  if (channel) {
    let answered: (() => void) | null = null
    channel.addEventListener('message', ({ data }) => {
      if (data.type === 'ask') {
        const items = own()
        if (Object.keys(items).length > 0) channel.postMessage({ type: 'copy', items })
      } else if (data.type === 'copy' && answered) {
        for (const [key, value] of Object.entries(data.items)) storage.setItem(PREFIX + key, value)
        answered()
      } else if (data.type === 'set') {
        storage.setItem(PREFIX + data.key, data.value)
      } else if (data.type === 'remove') {
        storage.removeItem(PREFIX + data.key)
      }
    })
    // A tab with its own copy (a reload) does not ask; a new one waits a moment for an open tab.
    if (Object.keys(own()).length === 0) {
      ready = new Promise((resolve) => {
        const done = () => {
          answered = null
          resolve()
        }
        answered = done
        setTimeout(done, waitMs)
        channel.postMessage({ type: 'ask' })
      })
    }
  }

  return {
    async getItem(key) {
      await ready
      return storage.getItem(PREFIX + key)
    },
    async setItem(key, value) {
      await ready
      storage.setItem(PREFIX + key, value)
      channel?.postMessage({ type: 'set', key, value })
    },
    async removeItem(key) {
      await ready
      storage.removeItem(PREFIX + key)
      channel?.postMessage({ type: 'remove', key })
    },
  }
}

/** Removes the session supabase-js kept in localStorage before step 9.1, which never expired. */
export function forgetStoredSession(storage: Pick<Storage, 'key' | 'removeItem' | 'length'>): void {
  const stale: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i)
    if (name && /^sb-.+-auth-token/.test(name)) stale.push(name)
  }
  for (const name of stale) storage.removeItem(name)
}
