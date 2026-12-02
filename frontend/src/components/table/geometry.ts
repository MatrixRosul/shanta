import { useMemo } from 'react'
import { useViewport } from '../../lib/hooks'

export interface Point {
  x: number
  y: number
}

/** Opponent angles (deg, screen space, 90° = bottom = me), clockwise from my left. */
const ANGLES: Record<number, number[]> = {
  1: [],
  2: [270],
  3: [205, 335],
  4: [180, 270, 0],
  5: [192, 246, 294, 348],
  6: [182, 226, 270, 314, 358],
}

export function relIndex(seat: number, mySeat: number, n: number) {
  return (((seat - mySeat) % n) + n) % n
}

export function seatAngle(rel: number, n: number): number {
  if (rel === 0) return 90
  return (ANGLES[n] ?? ANGLES[6])[rel - 1] ?? 270
}

export interface Sizes {
  handW: number
  trickW: number
  avatar: number
  deckW: number
  compact: boolean
  /** Short landscape phone: tighter vertical layout. */
  landscape: boolean
}

export function useSizes(): Sizes {
  const { w, h } = useViewport()
  return useMemo(() => {
    const compact = w < 640 || h < 520
    const landscape = h < 520 && w > h
    const handW = Math.round(Math.max(52, Math.min(w * 0.2, h * 0.115, 104)))
    const trickW = Math.round(Math.max(44, Math.min(w * 0.155, h * 0.09, 84)))
    const avatar = landscape ? 32 : compact ? 42 : 52
    const deckW = Math.round(Math.max(34, Math.min(trickW * 0.78, 60)))
    return { handW, trickW, avatar, deckW, compact, landscape }
  }, [w, h])
}

export interface TableGeometry {
  W: number
  H: number
  center: Point
  rx: number
  ry: number
  deck: Point
  seatPos: (rel: number) => Point
  trickPos: (rel: number) => Point
}

export function computeGeometry(W: number, H: number, n: number, s: Sizes): TableGeometry {
  const seatHalfW = s.compact ? 44 : 60
  const seatHalfH = s.landscape ? (s.avatar + 58) / 2 : s.compact ? (s.avatar + 62) / 2 : (s.avatar + 76) / 2
  const cx = W / 2
  const cy = H / 2
  const rx = Math.max(60, Math.min(W / 2 - seatHalfW - 4, H * 0.95))
  const ry = Math.max(40, H / 2 - seatHalfH - 2)

  const seatPos = (rel: number): Point => {
    if (rel === 0) return { x: cx, y: H + 34 }
    const a = (seatAngle(rel, n) * Math.PI) / 180
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }
  }
  const trickPos = (rel: number): Point => {
    const a = (seatAngle(rel, n) * Math.PI) / 180
    const R = s.trickW * (n > 4 ? 1.0 : n === 2 ? 0.55 : 0.88)
    const tcy = cy + (s.landscape ? H * 0.25 : 0)
    return { x: cx + R * Math.cos(a), y: tcy + R * (s.landscape ? 0.6 : 0.8) * Math.sin(a) }
  }
  const deckH = s.deckW * 1.4
  const deck: Point =
    W < 600 || s.landscape
      ? { x: 14 + s.deckW / 2 + 4, y: 12 + deckH / 2 }
      : { x: cx - Math.min(rx * 0.58, W / 2 - 80), y: cy - s.deckW * 0.2 }
  return { W, H, center: { x: cx, y: cy }, rx, ry, deck, seatPos, trickPos }
}
