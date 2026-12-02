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

/** Phone portrait, 6 players: side seats sit lower so the upper-left seat clears the deck. */
const PHONE_ANGLES: Record<number, number[]> = { 6: [158, 214, 270, 326, 22] }

export function seatAngle(rel: number, n: number, phone = false): number {
  if (rel === 0) return 90
  return ((phone && PHONE_ANGLES[n]) || ANGLES[n] || ANGLES[6])[rel - 1] ?? 270
}

export interface Sizes {
  handW: number
  trickW: number
  avatar: number
  deckW: number
  compact: boolean
  /** Short landscape phone: tighter vertical layout. */
  landscape: boolean
  /** Desktop (≥1024 × ≥600): everything scales with the viewport. */
  desktop: boolean
  /** UI scale for seat labels, HUD, my strip (1 on phones/tablets; ~1.25 at 1440×900, up to 1.45). */
  ui: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** `players` scales seats down a little on phones with 5–6 players. */
export function useSizes(players = 4): Sizes {
  const { w, h } = useViewport()
  return useMemo(() => {
    const compact = w < 640 || h < 520
    const landscape = h < 520 && w > h
    const desktop = w >= 1024 && h >= 600
    if (desktop) {
      const ui = clamp(Math.min(w / 1150, h / 720), 1, 1.45)
      const handW = Math.round(clamp(Math.min(h * 0.135, 104 * ui), 90, 150))
      const trickW = Math.round(clamp(Math.min(h * 0.11, 84 * ui), 76, 130))
      const avatar = Math.round(52 * ui)
      const deckW = Math.round(Math.min(trickW * 0.78, 60 * ui))
      return { handW, trickW, avatar, deckW, compact: false, landscape: false, desktop, ui }
    }
    const handW = Math.round(Math.max(52, Math.min(w * 0.2, h * 0.115, 104)))
    const trickW = Math.round(Math.max(44, Math.min(w * 0.155, h * 0.09, 84)))
    const avatar = landscape ? 32 : compact ? (players >= 5 ? 36 : 42) : 52
    const deckW = Math.round(Math.max(34, Math.min(trickW * 0.78, 60)))
    return { handW, trickW, avatar, deckW, compact, landscape, desktop: false, ui: 1 }
  }, [w, h, players])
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

/** `bottomInset`: space covered at the bottom (phone bidding panel) — opponents' seats move up to stay visible. */
export function computeGeometry(W: number, H: number, n: number, s: Sizes, bottomInset = 0): TableGeometry {
  const seatHalfW = s.compact ? 44 : 60 * s.ui
  const seatHalfH = s.landscape ? (s.avatar + 58) / 2 : s.compact ? (s.avatar + 62) / 2 : (s.avatar + 76 * s.ui) / 2
  const cx = W / 2
  const cy = H / 2
  // Landscape phones: the table is short and wide — seats go out to the screen edges so the bid dock
  // (centred at the bottom of the table) fits between the side seats.
  const rx = Math.max(60, s.landscape ? W / 2 - seatHalfW - 4 : Math.min(W / 2 - seatHalfW - 4, H * 0.95))
  const ry = Math.max(40, H / 2 - seatHalfH - 2)

  // Clearance above the top seat for its card fan + card-count badge (they hang above the avatar),
  // so nothing slides under the roadmap strip.
  const fanH = s.landscape ? 0 : s.avatar * 0.4
  const topPad = s.landscape ? 6 : fanH + 10
  const seatH = Math.max(H * 0.55, H - bottomInset)
  const seatCy = (topPad + seatH) / 2
  const seatRy = Math.max(40, (seatH - topPad) / 2 - seatHalfH - 2)

  const phone = W < 600 && !s.landscape
  const deckH = s.deckW * 1.4
  const deckTop = W < 600 || s.landscape
  const deck: Point = deckTop
    ? { x: 14 + s.deckW / 2 + 4, y: 12 + deckH / 2 }
    : // Tablet / desktop: lower-left inside the rim — opponents only ever sit on the upper half, so the stock
      // never crowds a seat or the trick, whatever the player count.
      { x: cx - Math.min(rx * 0.56, W / 2 - 80), y: Math.min(H - deckH / 2 - 30, cy + ry * 0.42) }
  // Deck + "тримає …" caption in the top-left corner: seats must stay clear of it.
  const deckRight = deck.x + s.deckW / 2 + 6
  const deckBottom = deck.y + deckH / 2 + 18

  // Opponents on the ellipse, then nudged so none overlaps the deck or another seat (narrow phones, 5–6 players).
  const seats: Point[] = [{ x: cx, y: H + 34 }]
  for (let rel = 1; rel < n; rel++) {
    const a = (seatAngle(rel, n, phone) * Math.PI) / 180
    const p = { x: cx + rx * Math.cos(a), y: seatCy + seatRy * Math.sin(a) }
    if (deckTop && p.x - seatHalfW < deckRight && p.y - seatHalfH - fanH < deckBottom) {
      p.y = deckBottom + seatHalfH + fanH
    }
    seats.push(p)
  }
  const gap = 2 * seatHalfH + fanH + 2
  const order = seats.slice(1).sort((p, q) => p.y - q.y)
  for (let i = 0; i < order.length; i++) {
    for (let j = 0; j < i; j++) {
      const up = order[j]
      const lo = order[i]
      if (Math.abs(lo.x - up.x) < seatHalfW * 1.9 && lo.y - up.y < gap) lo.y = up.y + gap
    }
  }
  const seatPos = (rel: number): Point => seats[rel] ?? { x: cx, y: cy }
  const trickPos = (rel: number): Point => {
    const a = (seatAngle(rel, n, phone) * Math.PI) / 180
    const R = s.trickW * (n > 4 ? (phone ? 0.86 : 1.0) : n === 2 ? 0.55 : 0.88)
    let tcy = cy + (s.landscape ? H * 0.25 : 0)
    if (s.desktop) {
      // Keep the top player's trick card clear of the top seat's name/score.
      const Rv = R * 0.66
      const topSeatBottom = Math.max(0, ...seats.slice(1).filter((q) => q.y < cy && Math.abs(q.x - cx) < s.trickW * 1.6).map((q) => q.y + seatHalfH))
      tcy = Math.max(tcy, topSeatBottom + 8 + s.trickW * 0.7 + Rv)
    }
    return { x: cx + R * Math.cos(a), y: tcy + R * (s.landscape ? 0.6 : s.desktop ? 0.66 : 0.8) * Math.sin(a) }
  }
  return { W, H, center: { x: cx, y: cy }, rx, ry, deck, seatPos, trickPos }
}
