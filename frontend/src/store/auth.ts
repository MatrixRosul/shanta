import { create } from 'zustand'
import type { User } from '../protocol'
import { navigate } from '../lib/router'
import { AUTH_TOKEN_KEY, AUTH_USER_KEY } from '../api/config'

const TOKEN_KEY = AUTH_TOKEN_KEY // the auth_token (docs/protocol.md, v2)
const USER_KEY = AUTH_USER_KEY // cached profile for instant first paint
const NEXT_KEY = 'shanta:next' // where to go after login

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, v: string | null) {
  try {
    if (v == null) localStorage.removeItem(key)
    else localStorage.setItem(key, v)
  } catch {
    /* private mode */
  }
}
function readUser(): User | null {
  try {
    const raw = read(USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

interface AuthState {
  token: string | null
  user: User | null
  signIn: (token: string, user: User) => void
  setUser: (user: User) => void
  /** Forget the session locally (no request). */
  clear: () => void
  /** Session rejected by the server: forget it and go to login, remembering where the user was. */
  expire: () => void
}

export const useAuth = create<AuthState>((set) => ({
  token: read(TOKEN_KEY),
  user: readUser(),
  signIn(token, user) {
    write(TOKEN_KEY, token)
    write(USER_KEY, JSON.stringify(user))
    set({ token, user })
  },
  setUser(user) {
    write(USER_KEY, JSON.stringify(user))
    set({ user })
  },
  clear() {
    write(TOKEN_KEY, null)
    write(USER_KEY, null)
    clearRoomSessions() // room seats belong to the account that took them
    set({ token: null, user: null })
  },
  expire() {
    if (!useAuth.getState().token) return
    rememberNext(location.pathname)
    useAuth.getState().clear()
    navigate('/login', true)
  },
}))

export const authToken = () => useAuth.getState().token

export function rememberNext(path: string) {
  if (path && path !== '/login') {
    try {
      sessionStorage.setItem(NEXT_KEY, path)
    } catch {
      /* ignore */
    }
  }
}

/** The page the user wanted before being sent to login (consumed once). */
export function takeNext(): string {
  try {
    const p = sessionStorage.getItem(NEXT_KEY)
    sessionStorage.removeItem(NEXT_KEY)
    return p && p.startsWith('/') && p !== '/login' ? p : '/'
  } catch {
    return '/'
  }
}

function clearRoomSessions() {
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith('shanta:session:')) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
  } catch {
    /* ignore */
  }
}
