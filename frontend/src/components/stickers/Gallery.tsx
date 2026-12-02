// DEV-ONLY: all stickers at the sizes they are used at (`?mock=1&scene=stickers`).
import { motion } from 'motion/react'
import { Sticker, STICKERS } from '.'

export default function Gallery() {
  return (
    <div className="felt min-h-dvh overflow-auto p-4 text-fg sm:p-8">
      <h1 className="mb-1 font-display text-2xl font-black">Стікерпак «Шантик»</h1>
      <p className="mb-6 text-sm text-fg-muted">{STICKERS.length} стікерів · 120 / 96 / 64 px · наведи, щоб побачити idle-рух</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4">
        {STICKERS.map((s) => (
          <div key={s.id} className="glass flex flex-col items-center gap-2 rounded-panel p-3">
            <motion.div animate={s.idle.animate} transition={s.idle.transition} style={{ transformOrigin: '50% 80%' }}>
              <Sticker id={s.id} size={120} />
            </motion.div>
            <div className="flex items-end gap-2">
              <Sticker id={s.id} size={96} />
              <Sticker id={s.id} size={64} />
            </div>
            <code className="text-xs text-fg-muted">{s.id}</code>
          </div>
        ))}
      </div>
    </div>
  )
}
