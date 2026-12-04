// "Твій хід" attention: one place that knows when MY turn starts/ends, how urgent it is,
// and what to do when the tab is in the background (title, favicon dot, vibration, optional tick).
import { useEffect, useRef, useState } from 'react'
import { usePrefs } from '../store/prefs'
import { serverNow } from './clock'

export type Urgency = 'calm' | 'soon' | 'now'

/** Remaining-time urgency for a timed turn: ≤10 s → soon, ≤5 s → now. */
export function useUrgency(active: boolean, deadline: number | null, totalSeconds: number): Urgency {
  const [u, setU] = useState<Urgency>('calm')
  useEffect(() => {
    if (!active || !deadline || totalSeconds <= 0) {
      setU('calm')
      return
    }
    const tick = () => {
      const left = (deadline - serverNow()) / 1000
      setU(left <= 5 ? 'now' : left <= 10 ? 'soon' : 'calm')
    }
    tick()
    const t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [active, deadline, totalSeconds])
  return u
}

/**
 * Fires side effects once per transition into my turn (`active` false → true).
 * Returns a counter that changes on every new turn (handy as an animation key).
 */
export function useTurnAttention(active: boolean): number {
  const [turnId, setTurnId] = useState(0)
  const prev = useRef(false)

  useEffect(() => {
    const was = prev.current
    prev.current = active
    if (!active || was) return
    setTurnId((n) => n + 1)

    const { vibration, turnSound } = usePrefs.getState()
    const interacted = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
    if (vibration && interacted) {
      try {
        navigator.vibrate?.([18])
      } catch {
        /* ignore */
      }
    }
    if (turnSound && interacted) playTick()

    const away = document.hidden || !document.hasFocus()
    if (!away) return
    const oldTitle = document.title
    // The room sets «<game> · <code>» as the title; prefix it so the tab still says which game it is.
    const title = `● Твій хід · ${oldTitle}`
    document.title = title
    const restoreIcon = setFaviconDot()
    const back = () => {
      if (document.hidden || !document.hasFocus()) return
      cleanup()
    }
    const cleanup = () => {
      if (document.title === title) document.title = oldTitle
      restoreIcon()
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    pending = cleanup
  }, [active])

  // Turn over (I acted, or time ran out) → restore title/favicon even if still in the background.
  useEffect(() => {
    if (!active && pending) {
      pending()
      pending = null
    }
  }, [active])
  useEffect(() => () => {
    pending?.()
    pending = null
  }, [])

  return turnId
}

let pending: (() => void) | null = null

/** Amber dot on the favicon (drawn on a canvas over the current icon). Returns a restore function. */
function setFaviconDot(): () => void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) return () => {}
  const orig = link.href
  const origType = link.type
  let cancelled = false
  const img = new Image()
  img.onload = () => {
    if (cancelled) return
    const s = 64
    const c = document.createElement('canvas')
    c.width = c.height = s
    const g = c.getContext('2d')
    if (!g) return
    g.drawImage(img, 0, 0, s, s)
    g.beginPath()
    g.arc(s - 15, 15, 13, 0, Math.PI * 2)
    g.fillStyle = '#ffc477'
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = '#15162a'
    g.stroke()
    link.type = 'image/png'
    link.href = c.toDataURL('image/png')
  }
  img.src = orig
  return () => {
    cancelled = true
    link.type = origType
    link.href = orig
  }
}

let ctx: AudioContext | null = null
/** A short, soft two-partial "tick" (synthesized; no asset). */
export function playTick() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
    const t = ctx.currentTime
    for (const [f, v] of [
      [880, 0.06],
      [1320, 0.025],
    ] as const) {
      const o = ctx.createOscillator()
      const gn = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t)
      o.frequency.exponentialRampToValueAtTime(f * 0.92, t + 0.14)
      gn.gain.setValueAtTime(0.0001, t)
      gn.gain.exponentialRampToValueAtTime(v, t + 0.008)
      gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
      o.connect(gn).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.18)
    }
  } catch {
    /* ignore */
  }
}
