// Говно — the game definition the platform sees. Table, settings, final, history and rules are lazy (own chunks);
// only the cover art and the badge mark are eager.
import { defineGame, lazyPart, type LobbySettingsProps, type RoomPartProps } from '../types'
import { GovnoArt, GovnoMark } from './Art'
import type { GovnoConfig, GovnoGameDetail, GovnoView } from './protocol'

export const govno = defineGame<GovnoView, GovnoConfig, GovnoGameDetail>({
  id: 'govno',
  title: 'Говно',
  tagline: 'Гра на реакцію: збіг — і всі б’ють по стопці',
  players: { min: 2, max: 6 },
  facts: ['Колода 36 карт', 'На реакцію', 'Без вибору карт'],
  accent: 'var(--color-ava-5)',
  howTo: [
    'Карти не обирають: у свій хід торкнись колоди — верхня карта летить відкритою на стопку.',
    'Збіг за мастю або номіналом з попередньою картою — всі б’ють по стопці. Останній забирає всю стопку.',
    'Вдарив без збігу — хибна рука: стопку забираєш ти.',
    'Хто першим позбувся карт — перше місце. У кого карти лишилися останнім — програв.',
  ],
  roundWord: 'Хід',

  Art: GovnoArt,
  Mark: GovnoMark,

  Rules: lazyPart<object>(() => import('./Rules')),
  LobbySettings: lazyPart<LobbySettingsProps<GovnoConfig>>(() => import('./Settings')),
  Table: lazyPart<RoomPartProps<GovnoView, GovnoConfig>>(() => import('./Table')),
  Final: lazyPart<RoomPartProps<GovnoView, GovnoConfig>>(() => import('./Final')),
  HistoryDetail: lazyPart<{ game: GovnoGameDetail }>(() => import('./HistoryDetail')),

  room: {
    selectable: () => [],
    isFinished: (g) => g.phase === 'finished',
  },
})
