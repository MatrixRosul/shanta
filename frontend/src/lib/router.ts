import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
window.addEventListener('popstate', emit)

export function navigate(path: string, replace = false) {
  if (path === location.pathname) return
  if (replace) history.replaceState(null, '', path + location.search)
  else history.pushState(null, '', path + location.search)
  emit()
}

export function usePath(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => location.pathname,
  )
}

export type Route =
  | { name: 'home' }
  | { name: 'room'; code: string }
  | { name: 'login' }
  | { name: 'profile' }
  | { name: 'game'; id: string }
  /** v3: a game's page (create a room, rules, my stats). `/games/:id` stays the finished-game detail. */
  | { name: 'play'; gameId: string }

export function matchRoute(path: string): Route {
  const m = /^\/r\/([A-Za-z0-9]{3,12})\/?$/.exec(path)
  if (m) return { name: 'room', code: m[1].toUpperCase() }
  if (/^\/login\/?$/.test(path)) return { name: 'login' }
  if (/^\/me\/?$/.test(path)) return { name: 'profile' }
  const g = /^\/games\/([^/]+)\/?$/.exec(path)
  if (g) return { name: 'game', id: decodeURIComponent(g[1]) }
  const p = /^\/play\/([^/]+)\/?$/.exec(path)
  if (p) return { name: 'play', gameId: decodeURIComponent(p[1]).toLowerCase() }
  return { name: 'home' }
}
