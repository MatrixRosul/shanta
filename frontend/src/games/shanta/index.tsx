// Шанта — the game definition the platform sees. Everything heavy (table, lobby settings, final, history detail,
// rules) is lazy and lands in Shanta's own chunks; only the art, the badge mark and the mode chips are eager.
import { defineGame, lazyPart, type LobbySettingsProps, type RoomPartProps } from '../types'
import type { GameSummary } from '../../protocol'
import { CardBackMark } from '../../components/cards/CardBack'
import { ShantaArt, ShantaMark } from './Art'
import { ModeIcons } from './modes'
import type { GameView, MatchConfig, ModeType, ShantaGameDetail } from './protocol'

function ShantaChips({ game, size = 13 }: { game: GameSummary; size?: number }) {
  return <ModeIcons modes={game.modes as ModeType[]} size={size} />
}

export const shanta = defineGame<GameView, MatchConfig, ShantaGameDetail>({
  id: 'shanta',
  title: 'Шанта',
  tagline: 'Карткова гра на взятки з замовленням',
  players: { min: 2, max: 6 },
  facts: ['Колода 36 карт', '5 режимів', 'Особлива 7♠'],
  accent: 'var(--color-accent)',
  howTo: [
    'Кожна роздача — прогноз: замов, скільки взяток візьмеш, і намагайся взяти рівно стільки.',
    'Партія — це режими: Стандарт (1 → X → 1 карта), Безкозирка, Плюса, Мінуса й Тьомка, де замовляють наосліп.',
    '7♠ можна покласти будь-коли: почати нею взятку з командою або забрати чи злити чужу.',
    'Перемагає той, у кого найбільше очок після всіх режимів.',
  ],
  roundWord: 'Роздача',

  Art: ShantaArt,
  Mark: ShantaMark,
  SummaryChips: ShantaChips,

  Rules: lazyPart<object>(() => import('./table/RulesSheet').then((m) => ({ default: m.RulesContent }))),
  LobbySettings: lazyPart<LobbySettingsProps<MatchConfig>>(() => import('./Settings').then((m) => ({ default: m.MatchSettings }))),
  Table: lazyPart<RoomPartProps<GameView, MatchConfig>>(() =>
    import('./Table').then(({ GameScreen }) => ({
      // Shanta's deck keeps its own monogram on the backs.
      default: (p: RoomPartProps<GameView, MatchConfig>) => (
        <CardBackMark.Provider value="Ш">
          <GameScreen {...p} />
        </CardBackMark.Provider>
      ),
    })),
  ),
  Final: lazyPart<RoomPartProps<GameView, MatchConfig>>(() => import('./Final').then((m) => ({ default: m.FinalScreen }))),
  HistoryDetail: lazyPart<{ game: ShantaGameDetail }>(() => import('./HistoryDetail')),

  room: {
    roundKey: (g) => g.deal_index,
    // A selected card survives a state only while it's still in my hand and it's my move.
    selectable: (g) => (g.legal_plays ? g.hand : []),
    isFinished: (g) => g.phase === 'finished',
  },
})
