// Small device-local preferences (persisted in localStorage).
import { create } from 'zustand'

const KEY = 'shanta:prefs'

interface Prefs {
  /** Soft synthesized "tick" when my turn starts. Off by default. */
  turnSound: boolean
  /** Short vibration when my turn starts (phones). On by default. */
  vibration: boolean
  set: (p: Partial<Omit<Prefs, 'set'>>) => void
}

function load(): Pick<Prefs, 'turnSound' | 'vibration'> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { turnSound: v.turnSound === true, vibration: v.vibration !== false }
  } catch {
    return { turnSound: false, vibration: true }
  }
}

export const usePrefs = create<Prefs>((set, get) => ({
  ...load(),
  set(p) {
    set(p)
    const { turnSound, vibration } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ turnSound, vibration }))
    } catch {
      /* ignore */
    }
  },
}))
