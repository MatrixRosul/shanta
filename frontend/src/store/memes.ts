// Private meme reactions: the list + images (as blob object URLs) for this session. Never persisted.
import { create } from 'zustand'
import { getBackend } from '../api'
import type { Meme } from '../protocol'
import { useAuth } from './auth'

export const MEME_PREFIX = 'meme:'
export const isMeme = (sticker: string) => sticker.startsWith(MEME_PREFIX)
export const memeId = (sticker: string) => sticker.slice(MEME_PREFIX.length)

interface MemesState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  list: Meme[]
  /** id → object URL (missing until the image has loaded). */
  urls: Record<string, string>
  load: () => Promise<void>
  reset: () => void
}

let gen = 0

export const useMemes = create<MemesState>((set, get) => ({
  status: 'idle',
  list: [],
  urls: {},
  async load() {
    if (get().status === 'loading' || get().status === 'ready') return
    const my = ++gen
    set({ status: 'loading' })
    try {
      const be = await getBackend()
      const list = await be.memes()
      if (my !== gen) return
      set({ list, status: 'ready' })
      // Images load in the background, a few at a time; captions work without them.
      const queue = [...list]
      const worker = async () => {
        for (let m = queue.shift(); m; m = queue.shift()) {
          try {
            const blob = await be.memeImage(m.url)
            if (my !== gen) return
            const url = URL.createObjectURL(blob)
            set((s) => ({ urls: { ...s.urls, [m!.id]: url } }))
          } catch {
            /* leave this one caption-only */
          }
        }
      }
      await Promise.all([worker(), worker(), worker()])
    } catch {
      if (my === gen) set({ status: 'error' })
    }
  },
  reset() {
    gen++
    Object.values(get().urls).forEach((u) => URL.revokeObjectURL(u))
    set({ status: 'idle', list: [], urls: {} })
  },
}))

export const memeById = (id: string) => useMemes.getState().list.find((m) => m.id === id)

// Logout / expired session → drop everything (and free the blobs).
useAuth.subscribe((s, prev) => {
  if (prev.token && s.token !== prev.token) useMemes.getState().reset()
})
