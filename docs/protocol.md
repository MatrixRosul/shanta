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
  max_deal_repeats: "once" | "per_player"   // скільки разів грається роздача з X карт у Стандарті (за замовч. "per_player")
  extra_mode_deals: number | "per_player"  // роздач у кожному додатковому режимі: 1..12 або N гравців (за замовч. "per_player")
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
  my_last_trick: { seat: number; card: string; seven_mode: string | null; declared_suit: string | null }[] | null  // ЛИШЕ для глядача: його остання забрана взятка в цій роздачі (правила §6.1.6)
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

---

# Акаунти та історія ігор (v2)

Вхід — логін + пароль, без підтверджень. Сервер видає **токен сесії** (`auth_token`), клієнт зберігає його в
`localStorage["shanta:auth"]` і шле в кожному REST-запиті: `Authorization: Bearer <auth_token>`.
Створювати кімнату й приєднуватись можна **лише залогіненим** (інакше 401). Токен кімнати (`token`) і WebSocket — як раніше.

Помилки: `{"detail": "текст українською"}`; 400 — валідація, 401 — не залогінений/невірний токен,
403 — немає доступу, 404 — не знайдено, 409 — логін зайнятий, 429 — забагато спроб входу.

## Типи

```ts
type User = { id: string; username: string; display_name: string; created_at: string /* ISO */ }

type Stats = {
  games_played: number
  wins: number                 // місце 1 (включно з нічиєю за 1 місце)
  best_score: number | null
  avg_score: number | null     // округлено до цілого
  avg_place: number | null     // 1 знак після коми
}

type GamePlayer = {
  seat: number
  name: string                 // ім'я в момент гри
  user_id: string | null       // null для ботів
  is_bot: boolean
  score: number
  place: number                // 1 = переможець (нічия → однакове місце)
  is_me: boolean
}

type GameSummary = {
  id: string
  code: string                 // код кімнати
  started_at: string
  finished_at: string
  players_count: number
  deals_total: number
  modes: ModeType[]            // увімкнені режими по порядку
  my_seat: number
  my_score: number
  my_place: number
  players: GamePlayer[]        // відсортовано за місцем
}

type GameDetail = GameSummary & {
  config: MatchConfig
  schedule: { mode: ModeType; hand_size: number }[]
  history: GameView["history"]   // повна історія роздач (як у GameView)
}
```

## REST

| Метод | Шлях | Тіло | Відповідь |
|---|---|---|---|
| POST | `/api/auth/register` | `{username, password}` | `{auth_token, user: User}` · 409 якщо логін зайнятий |
| POST | `/api/auth/login` | `{username, password}` | `{auth_token, user: User}` · 401 невірні дані · 429 |
| POST | `/api/auth/logout` | — | `{ok: true}` (токен стає недійсним) |
| GET | `/api/me` | — | `{user: User, stats: Stats}` |
| PATCH | `/api/me` | `{display_name}` | `{user: User}` |
| GET | `/api/me/games?limit=20&offset=0` | — | `{items: GameSummary[], total: number}` (нові спершу) |
| GET | `/api/games/{id}` | — | `GameDetail` · 403 якщо ти не грав у цій партії |
| POST | `/api/rooms` | — (тіло ігнорується) | `{code, player_id, token}` · ім'я гравця = `display_name` |
| POST | `/api/rooms/{code}/join` | — | `{code, player_id, token}`. Якщо ти **вже** в цій кімнаті — повертає твою існуючу сесію (можна перепідключитися з іншого пристрою навіть під час гри) |

Правила: логін 3–20 символів (літери будь-якої мови, цифри, `_`, `.`, `-`), регістр не важливий для унікальності;
пароль 6–128 символів; `display_name` 1–24 символи (за замовчуванням = логін).

`RoomState.players[]` отримує поле `user_id: string | null`.

Партія зберігається в історію автоматично, коли переходить у `finished` (для всіх людей у ній; боти — лише як суперники в таблиці).

## Меми (приватні реакції з фото друзів)

Фото **ніколи не лежать у git** (`assets/memes/` у .gitignore). Обробка: `backend/scripts/make_memes.py`,
завантаження на сервер: `backend/scripts/upload_memes.py` (потрібен `ADMIN_TOKEN`). Картинки зберігаються в БД.

| Метод | Шлях | Відповідь |
|---|---|---|
| GET | `/api/memes` (Bearer) | `[{id, caption, url}]` у потрібному порядку; `url` = `/api/memes/{id}.webp` |
| GET | `/api/memes/{id}.webp` (Bearer) | WEBP ~384px (квадрат з кремовою рамкою й прозорим фоном), `Cache-Control: private` |

Оскільки `<img src>` не шле заголовок Authorization, клієнт завантажує картинку через `fetch` з Bearer і показує через blob URL.

Реакція мемом: `{"type": "react", "sticker": "meme:<id>"}` → `{"type": "reaction", "player_id": "...", "sticker": "meme:<id>"}`.
Сервер приймає лише id наявних мемів. Підпис показує клієнт (стрічка як у стікерів), тож він не «запечений» у картинку.

## Активні кімнати (швидке повернення)

`GET /api/me/rooms` (Bearer) → кімнати, де користувач має місце і гра ще не завершена, найсвіжіші першими:
`[{code, status: "lobby"|"playing", players: [{name, is_bot, user_id, connected}], online, deal: {index, total} | null, score: number | null, last_activity}]`.
Повернення: `POST /api/rooms/{code}/join` повертає те саме місце й токен (нового гравця не створює).
Кімнати живуть у пам'яті сервера: зникають після 6 годин без активності, коли всі відключились, або після перезапуску сервера. Завершені партії зберігаються в історії (БД).
