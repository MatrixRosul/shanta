const envUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '')

/** Base for REST calls. Empty string = same origin (Vite proxy in dev). */
export const API_BASE = envUrl ?? ''

export function wsUrl(path: string): string {
  if (envUrl) return envUrl.replace(/^http/, 'ws') + path
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${location.host}${path}`
}

/** Dev-only mock mode: `?mock=1` (sticky for the tab via sessionStorage). */
export const MOCK_ENABLED: boolean = (() => {
  if (!import.meta.env.DEV) return false
  const q = new URLSearchParams(location.search)
  if (q.get('mock') === '0') {
    sessionStorage.removeItem('shanta:mock')
    return false
  }
  if (q.has('mock')) sessionStorage.setItem('shanta:mock', '1')
  return sessionStorage.getItem('shanta:mock') === '1'
})()

/** Storage keys for the login session. Mock mode uses its own keys so a fake token
 *  never reaches the real backend (that caused spurious logouts in dev). */
export const AUTH_TOKEN_KEY = MOCK_ENABLED ? 'shanta:mock:auth' : 'shanta:auth'
export const AUTH_USER_KEY = MOCK_ENABLED ? 'shanta:mock:user' : 'shanta:user'
