# Протокол клієнт ↔ сервер (v1)

Бекенд: FastAPI, `http://localhost:8010`. Фронтенд у dev проксіює `/api` і `/ws` на бекенд (Vite proxy).
У проді адреса бекенду береться з `VITE_API_URL` (http/https), WebSocket — та сама адреса з `ws/wss`.

Акаунтів поки немає: гравець вводить ім'я, отримує `token`, який зберігається в `localStorage`
(ключ `shanta:session:<CODE>`) і використовується для перепідключення.

## Позначення

- `Suit`: `"H" | "D" | "C" | "S"` (♥ ♦ ♣ ♠)
- `CardCode`: номінал + масть: `"6H" "7S" "10D" "JC" "QH" "KS" "AD"`
- `SevenMode`: `"lead_high_trump" | "lead_high_suit" | "lead_low_suit" | "take" | "dump"`
- `ModeType`: `"standard" | "no_trump" | "plus" | "minus" | "dark"`

## REST

| Метод | Шлях | Тіло | Відповідь |
|---|---|---|---|
| POST | `/api/rooms` | `{name}` | `{code, player_id, token}` — створює кімнату, ти хост |
| POST | `/api/rooms/{code}/join` | `{name}` | `{code, player_id, token}`; 404 — нема кімнати, 409 — повна (6) або гра вже йде |
| GET | `/api/rooms/{code}` | — | `{code, status, player_count}` |

Код кімнати — 5 великих літер/цифр, напр. `K7Q2M`.

## WebSocket `/ws/{code}?token=...`

Після підключення сервер одразу шле `state`. Далі шле `state` після **кожної** зміни (стан персоналізований: свої карти бачиш лише ти).

### Клієнт → сервер

```jsonc
{"type": "set_config", "config": MatchConfig}   // лише хост, лише в лобі
{"type": "add_bot"}                             // лише хост, лобі; бот з випадковими легальними ходами
{"type": "remove_player", "player_id": "..."}   // лише хост, лобі
{"type": "start"}                               // лише хост, 2–6 гравців
{"type": "bid", "value": 3}
{"type": "play", "card": "7S", "seven_mode": "lead_low_suit", "declared_suit": "D"}  // seven_mode/declared_suit лише для 7♠
{"type": "react", "sticker": "lol"}               // id зі стікерпаку (див. нижче); антиспам 0.8 с
{"type": "back_to_lobby"}                       // лише хост, після фіналу
```

### Сервер → клієнт

```jsonc
{"type": "state", "state": RoomState}
{"type": "reaction", "player_id": "...", "sticker": "lol"}
{"type": "error", "message": "Not your turn"}
```

## Типи

```ts
type RoomState = {
  code: string
  me: string                       // мій player_id
  host_id: string
  status: "lobby" | "playing" | "finished"
  config: MatchConfig
  players: { id: string; name: string; seat: number; is_bot: boolean; connected: boolean }[]  // сортовано за seat
  game: GameView | null            // null у лобі
}

type MatchConfig = {
  modes: ModeType[]                // увімкнені режими по порядку; за замовч. всі 5
  max_deal_repeats: "once" | "per_player"   // скільки разів грається роздача з X карт у Стандарті
  extra_mode_deals: number         // роздач у кожному додатковому режимі (за замовч. 1)
  dark_multiplier: number          // 2
  turn_seconds: number             // 0 = без таймера; за замовч. 45
}

type GameView = {
  phase: "bidding" | "playing" | "trick_complete" | "deal_complete" | "finished"
  deal_index: number               // 0-based
  deals_total: number
  schedule: { mode: ModeType; hand_size: number }[]  // увесь план партії (дорожня карта); schedule[deal_index] — поточна роздача
  mode: ModeType
  hand_size: number                // карт на руці на початку роздачі
  first_seat: number               // кому першому роздали (першим замовляє і ходить)
  trump: Suit | null               // null у Безкозирці, під час замовлень у Тьомці, і коли trump_card = "7S" (роздача без козиря)
  trump_card: CardCode | null      // відкрита карта-козир (під колодою), або null
  trump_card_owner_seat: number | null  // якщо роздано всі 36: у кого опинилась відкрита карта-козир
  turn_seat: number | null         // чий хід (замовлення або карта)
  turn_deadline: number | null     // unix ms, коли вийде час
  hand: CardCode[]                 // мої карти (відсортовані); [] якщо hand_hidden
  hand_hidden: boolean             // true під час замовлень у Тьомці
  seats: {
    seat: number
    player_id: string
    bid: number | null             // null — ще не замовив / режим без замовлень
    taken: number
    card_count: number
    score: number                  // загальний рахунок партії
  }[]
  trick: { seat: number; card: CardCode; seven_mode: SevenMode | null; declared_suit: Suit | null }[]
  trick_winner_seat: number | null // заповнено у фазі trick_complete
  allowed_bids: number[] | null    // лише коли мій хід замовляти
  legal_plays: { card: CardCode; seven_mode: SevenMode | null; declared_suit: Suit | null }[] | null  // лише коли мій хід
  history: {
    deal_index: number
    mode: ModeType
    hand_size: number
    trump: Suit | null
    results: { seat: number; bid: number | null; taken: number; points: number; total: number }[]
  }[]
  winners: number[] | null         // seats переможців у фазі finished
}
```

## Темп (сервер)

- `trick_complete`: взятка лежить на столі ~1.5 с, потім забирається (наступна фаза).
- `deal_complete`: ~5 с на показ результатів роздачі, потім нова роздача (нова `deal_index`, `phase` = `bidding` або `playing`).
- Боти ходять із затримкою 0.7–1.4 с.
- Таймер: коли `turn_deadline` минув — автохід (найменше дозволене замовлення / найнижча легальна карта, не 7♠).

## Стікерпак

Id стікерів (сервер приймає лише їх): `yes` «Є!», `lol` «Ха-ха», `wow` «Ого!», `cry` «Недобір…», `sweat` «Перебір», `seven` «7♠ моя»,
`dark` «Темню», `trump` «Козир!», `hurry` «Ну ходи вже», `clap` «Респект», `facepalm` «Ой-йой», `luck` «Щастить!».
Додаючи стікер — онови `STICKERS` у `backend/app/rooms.py` і пак у фронтенді.
