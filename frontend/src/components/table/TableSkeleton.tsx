// Lightweight placeholder of the game table, shown until the first room state arrives (or the table is measured),
// so entering a room never shows an empty felt. Pure CSS shapes — no data needed.
export function TableSkeleton({ label = 'Сідаємо за стіл…' }: { label?: string }) {
  const seats = [
    { left: '50%', top: '14%' },
    { left: '12%', top: '42%' },
    { left: '88%', top: '42%' },
    { left: '26%', top: '18%' },
    { left: '74%', top: '18%' },
  ]
  return (
    <div className="absolute inset-0" role="status" aria-live="polite" aria-busy="true">
      <div className="absolute inset-x-[6%] inset-y-[6%] rounded-full border border-line/10 bg-haze/[0.02]" />
      {seats.map((p, i) => (
        <div key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: p.left, top: p.top }}>
          <div className="h-11 w-11 animate-pulse rounded-full bg-haze/10 motion-reduce:animate-none" />
          <div className="mx-auto mt-2 h-2.5 w-14 animate-pulse rounded-full bg-haze/10 motion-reduce:animate-none" />
        </div>
      ))}
      <div className="absolute inset-0 grid place-items-center">
        <div className="flex items-center gap-2.5 rounded-full bg-night/30 px-4 py-2 text-sm font-semibold text-fg-muted">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent motion-reduce:animate-none" aria-hidden />
          {label}
        </div>
      </div>
    </div>
  )
}

/** Full-screen version for the room route while the WebSocket delivers the first state. */
export function GameSkeleton() {
  return (
    <div className="felt fixed inset-0 flex flex-col px-safe">
      <div className="mx-auto mt-[calc(env(safe-area-inset-top)+12px)] h-9 w-40 animate-pulse rounded-full bg-haze/8 motion-reduce:animate-none" />
      <div className="relative min-h-0 flex-1">
        <TableSkeleton />
      </div>
      <div className="flex justify-center gap-1.5 pb-[max(env(safe-area-inset-bottom),18px)]">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-20 w-14 animate-pulse rounded-lg bg-haze/8 motion-reduce:animate-none" style={{ transform: `rotate(${(i - 2) * 5}deg)` }} />
        ))}
      </div>
    </div>
  )
}
