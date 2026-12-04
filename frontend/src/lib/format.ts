export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  if (b === 1) return one
  return many
}

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

export const initials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

/** Stable pastel avatar colour (`--color-ava-1..6`) for a player id. */
export function avatarColor(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return `var(--color-ava-${(h % 6) + 1})`
}

export function haptic(ms = 12) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* ignore */
  }
}

export const fmtScore = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n))

const pad = (n: number) => String(n).padStart(2, '0')
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "щойно", "12 хв тому", "сьогодні, 18:40", "вчора, 21:05", "3 бер., 18:40", "3 бер. 2025". */
export function fmtWhen(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const diff = (now.getTime() - d.getTime()) / 60000
  if (diff >= 0 && diff < 1) return 'щойно'
  if (diff >= 0 && diff < 60) return `${Math.floor(diff)} хв тому`
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (sameDay(d, now)) return `сьогодні, ${time}`
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (sameDay(d, y)) return `вчора, ${time}`
  const date = d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })
  return d.getFullYear() === now.getFullYear() ? `${date}, ${time}` : `${date} ${d.getFullYear()}`
}

/** "2 грудня 2026" (genitive month, as in "з 2 грудня 2026"). */
export const fmtSince = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*р\.?$/, '')

export function fmtDuration(fromIso: string, toIso: string): string {
  const m = Math.max(1, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000))
  return m < 60 ? `${m} хв` : `${Math.floor(m / 60)} год ${m % 60 ? `${m % 60} хв` : ''}`.trim()
}

/** «2–6 гравців» / «4 гравці». */
export const playersLabel = (min: number, max: number) =>
  `${min === max ? max : `${min}–${max}`} ${plural(max, 'гравець', 'гравці', 'гравців')}`
