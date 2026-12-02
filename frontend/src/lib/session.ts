export interface StoredSession {
  player_id: string
  token: string
  name: string
}

const key = (code: string) => `shanta:session:${code.toUpperCase()}`

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback
  }
}

export const loadSession = (code: string): StoredSession | null =>
  safe(() => {
    const raw = localStorage.getItem(key(code))
    if (!raw) return null
    const s = JSON.parse(raw) as Partial<StoredSession>
    return s && typeof s.token === 'string' && typeof s.player_id === 'string'
      ? { player_id: s.player_id, token: s.token, name: s.name ?? '' }
      : null
  }, null)

export const saveSession = (code: string, s: StoredSession) =>
  safe(() => localStorage.setItem(key(code), JSON.stringify(s)), undefined)

export const clearSession = (code: string) => safe(() => localStorage.removeItem(key(code)), undefined)
