// Server clock estimate. `turn_deadline` is server unix ms, so deadline math must use the server's
// clock, not the device's (phones are often seconds off). The store feeds `server_now` from every
// `state` message; we keep a smoothed offset (server − local).

let offset = 0
let synced = false

/** Record a server timestamp (unix ms) received just now. */
export function syncServerClock(serverNow: number | undefined | null) {
  if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return
  const sample = serverNow - Date.now()
  // Network delay only ever makes the sample too small; smooth jitter but follow real jumps quickly.
  if (!synced || Math.abs(sample - offset) > 2000) offset = sample
  else offset += (sample - offset) * 0.3
  synced = true
}

/** Current time on the server's clock (unix ms). Falls back to Date.now() until the first sync. */
export function serverNow(): number {
  return Date.now() + offset
}

/** Milliseconds left until a server-clock deadline (never negative). */
export function msUntil(deadline: number): number {
  return Math.max(0, deadline - serverNow())
}
