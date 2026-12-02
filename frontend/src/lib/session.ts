export interface StoredSession {
  player_id: string
  token: string
  name: string
}

const key = (code: string) => `shanta:session:${code.toUpperCase()}`
const NAME_KEY = 'shanta:name'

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

export const loadName = () => safe(() => localStorage.getItem(NAME_KEY) ?? '', '')
export const saveName = (n: string) => safe(() => localStorage.setItem(NAME_KEY, n), undefined)

/** Rooms this browser has sessions for (most recent first is not tracked; sorted by code). */
export const listSessions = (): { code: string; name: string }[] =>
  safe(() => {
    const out: { code: string; name: string }[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k?.startsWith('shanta:session:')) continue
      const code = k.slice('shanta:session:'.length)
      const s = loadSession(code)
      if (s) out.push({ code, name: s.name })
    }
    return out.sort((a, b) => a.code.localeCompare(b.code))
  }, [])
