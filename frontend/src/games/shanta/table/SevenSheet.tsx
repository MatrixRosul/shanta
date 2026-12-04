import { motion } from 'motion/react'
import type { Suit } from '../../../protocol'
import type { LegalPlay } from '../protocol'
import { SUIT_NAME, SUITS } from '../../../lib/cards'
import { sevenHint } from '../cards'
import { Sheet } from '../../../components/ui/Sheet'
import { SuitIcon } from '../../../components/cards/SuitIcon'
import { PlayingCard } from '../../../components/cards/PlayingCard'

interface Props {
  options: LegalPlay[] | null
  onPick: (p: LegalPlay) => void
  onClose: () => void
}

export function SevenSheet({ options, onPick, onClose }: Props) {
  const opts = options ?? []
  const leading = opts.some((o) => o.seven_mode?.startsWith('lead_'))
  const find = (mode: LegalPlay['seven_mode'], suit: Suit | null = null) =>
    opts.find((o) => o.seven_mode === mode && (suit == null || o.declared_suit === suit))
  const highTrump = find('lead_high_trump')

  return (
    <Sheet
      open={options != null}
      onClose={onClose}
      title={
        <span className="flex items-center gap-3">
          <span className="-my-2 inline-block rotate-[-6deg]">
            <PlayingCard card="7S" w={34} shadow="sm" />
          </span>
          {leading ? 'Команда для 7♠' : 'Як зіграти 7♠?'}
        </span>
      }
    >
      {leading ? (
        <div className="space-y-4">
          {highTrump && (
            <Option onClick={() => onPick(highTrump)} title="Старший козир" hint={sevenHint('lead_high_trump')} accent />
          )}
          <SuitRow title="Старша карта масті" label="Старша" hint={sevenHint('lead_high_suit')} pick={(s) => find('lead_high_suit', s)} onPick={onPick} />
          <SuitRow title="Найнижча карта масті" label="Найнижча" hint={sevenHint('lead_low_suit')} pick={(s) => find('lead_low_suit', s)} onPick={onPick} />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {find('take') && <Option onClick={() => onPick(find('take')!)} title="Забрати" hint={sevenHint('take')} accent />}
          {find('dump') && <Option onClick={() => onPick(find('dump')!)} title="Злити" hint={sevenHint('dump')} />}
        </div>
      )}
    </Sheet>
  )
}

function Option({ title, hint, onClick, accent }: { title: string; hint: string; onClick: () => void; accent?: boolean }) {
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={`w-full rounded-2xl border p-4 text-left transition-colors ${
        accent ? 'border-accent/40 bg-accent/10 hover:bg-accent/20' : 'border-line/10 bg-haze/[0.04] hover:bg-haze/[0.08]'
      }`}
    >
      <div className="font-display text-lg font-extrabold text-fg">{title}</div>
      <div className="mt-0.5 text-sm text-fg-muted">{hint}</div>
    </motion.button>
  )
}

function SuitRow({
  title,
  label,
  hint,
  pick,
  onPick,
}: {
  title: string
  /** Short word for the suit buttons' aria-label («Старша чирва»). */
  label: string
  hint: string
  pick: (s: Suit) => LegalPlay | undefined
  onPick: (p: LegalPlay) => void
}) {
  return (
    <div>
      <div className="mb-2 text-left">
        <div className="font-display text-lg font-extrabold leading-tight text-fg">{title}</div>
        <div className="mt-0.5 text-[13px] leading-snug text-fg-muted">{hint}</div>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {SUITS.map((s) => {
          const p = pick(s)
          return (
            <motion.button
              key={s}
              whileTap={p ? { scale: 0.94 } : undefined}
              disabled={!p}
              onClick={() => p && onPick(p)}
              className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-btn bg-card text-suit-black shadow-[var(--shadow-card)] disabled:opacity-30"
              aria-label={`${label} ${SUIT_NAME[s].toLowerCase()}`}
            >
              <SuitIcon suit={s} size={26} />
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}
