import { AnimatePresence, motion } from 'motion/react'
import { alpha, CARD_RADIUS, shadow } from '../../../lib/theme'
import type { CardCode } from '../../../protocol'
import type { ModeType } from '../protocol'
import { CardBack } from '../../../components/cards/CardBack'
import { PlayingCard } from '../../../components/cards/PlayingCard'

interface Props {
  w: number
  mode: ModeType
  /** Cards left in the stock (excluding the trump card). */
  stock: number
  trumpCard: CardCode | null
  /** Dark-mode bidding: trump exists but is still hidden. */
  trumpHidden: boolean
  /** All 36 cards dealt: the trump was shown, then shuffled back in — its holder is secret. */
  shuffledIn: boolean
  revealDelay: number
}

/** Stock pile with the face-up trump card peeking out from underneath. */
export function DeckTrump({ w, mode, stock, trumpCard, trumpHidden, shuffledIn, revealDelay }: Props) {
  const h = w * 1.4
  const layers = Math.min(4, Math.max(stock > 0 ? 1 : 0, Math.ceil(stock / 3)))
  const noTrump = mode === 'no_trump'
  const showDeck = layers > 0 || trumpHidden

  return (
    <div className="relative" style={{ width: w * 1.9, height: h * 1.05 }}>
      {/* trump card: rotated, peeking from under the deck */}
      <AnimatePresence>
        {!noTrump && (trumpCard || trumpHidden) && (
          <motion.div
            key={trumpCard ?? 'hidden'}
            className="absolute"
            style={{
              width: w,
              height: h,
              left: showDeck ? w * 0.62 : w * 0.45,
              top: h * 0.02,
              zIndex: 1,
            }}
            initial={{ x: -w * 0.5, rotate: 0, opacity: 0 }}
            animate={{ x: 0, rotate: showDeck ? 90 : 8, opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
            transition={{ delay: revealDelay, type: 'spring', stiffness: 200, damping: 22 }}
          >
            {trumpHidden ? (
              <div className="relative h-full w-full">
                <CardBack w={w} />
                <div
                  className="absolute inset-0 grid place-items-center font-display text-2xl font-black text-fg"
                  style={{ textShadow: `0 0 12px ${alpha('accent', 80)}`, rotate: '-90deg' }}
                >
                  ?
                </div>
              </div>
            ) : (
              <PlayingCard card={trumpCard} w={w} initialFaceDown flipDelay={revealDelay + 0.25} shadow="md" />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* the stock */}
      {showDeck && (
        <div className="absolute left-0 top-0" style={{ width: w, height: h, zIndex: 2 }}>
          {Array.from({ length: Math.max(1, layers) }, (_, i) => (
            <div
              key={i}
              className="absolute"
              style={{
                width: w,
                height: h,
                left: -i * 1.2,
                top: -i * 1.6,
                borderRadius: w * CARD_RADIUS,
                boxShadow: shadow('card-sm'),
              }}
            >
              <CardBack w={w} />
            </div>
          ))}
        </div>
      )}

      {shuffledIn && trumpCard && (
        <div className="absolute -bottom-4 left-0 whitespace-nowrap text-[11px] text-fg-muted" title="Козир показали й замішали в колоду — у кого він, невідомо">
          замішано в колоду
        </div>
      )}
    </div>
  )
}
