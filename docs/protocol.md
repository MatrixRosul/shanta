# Протокол клієнт ↔ сервер (v3 — платформа ігор)

> v3: сайт — платформа карткових ігор. Кімната належить одній грі (`game_id`). Спільне (акаунти, кімнати, лобі,
> стікери, історія) описане тут; усе, що стосується конкретної гри, — у розділі цієї гри (зараз: «Шанта»).
> Див. «Платформа ігор (v3)» внизу.

Бекенд: FastAPI, `http://localhost:8010`. Фронтенд у dev проксіює `/api` і `/ws` на бекенд (Vite proxy).
У проді адреса бекенду береться з `VITE_API_URL` (http/https), WebSocket — та сама адреса з `ws/wss`.

Вхід — через акаунт (логін + пароль, див. «Акаунти та історія ігор» нижче). Створити кімнату чи приєднатися може лише
залогінений користувач; сервер видає **токен місця в кімнаті** (`token`), за яким відкривається WebSocket і
відбувається перепідключення. Ім'я гравця в кімнаті = `display_name` акаунта.

Усі тексти помилок (`detail` у REST, `message` у WebSocket) — **українською**; сервер ніколи не повертає
Python-repr чи сирий ввід клієнта. Помилка валідації тіла запиту — `422 {"detail": "Некоректні дані запиту"}`.

## Позначення

- `Suit`: `"H" | "D" | "C" | "S"` (♥ ♦ ♣ ♠)
- `CardCode`: номінал + масть: `"6H" "7S" "10D" "JC" "QH" "KS" "AD"`
- `SevenMode`: `"lead_high_trump" | "lead_high_suit" | "lead_low_suit" | "take" | "dump"`
- `ModeType`: `"standard" | "no_trump" | "plus" | "minus" | "dark"`

## REST

| Метод | Шлях | Тіло | Відповідь |
|---|---|---|---|
Усі `/api/rooms*` (крім `GET /api/rooms/{code}`) — з `Authorization: Bearer <auth_token>`, інакше 401.

| Метод | Шлях | Тіло | Відповідь |
|---|---|---|---|
| POST | `/api/rooms` | `{game_id?}` (за замовч. `"shanta"`) | `{code, player_id, token, game_id}` — створює кімнату гри, ти хост; 404 — невідома гра, 409 — гра ще недоступна · 429 якщо в тебе вже 5 незавершених кімнат, де ти хост |
| POST | `/api/rooms/{code}/join` | — | `{code, player_id, token, game_id}`; 404 — нема кімнати, 409 — повна (`max_players` гри; Шанта — 6), «Гра вже йде» або «Гра вже завершилась» |
| GET | `/api/rooms/{code}` | — | `{code, game_id, status, player_count, max_players}` |
| GET | `/api/health` | — | `{ok: true, rooms: number}` — для health-check платформи |

Код кімнати — 5 великих літер/цифр, напр. `K7Q2M`.

## WebSocket `/ws/{code}?token=...`

Після підключення сервер одразу шле `state`. Далі шле `state` після **кожної** зміни (стан персоналізований: свої карти бачиш лише ти).

- Повідомлення — лише текстові JSON-об'єкти (≤ 16 000 символів). Бінарний кадр, некоректний JSON
  (зокрема `Infinity`/`NaN`), не-об'єкт, невідомий тип чи неправильні типи полів (напр. `"value": true`, `"card": ""`,
  `config` не об'єкт) → `{"type": "error", "message": "..."}`, **з'єднання не рветься**.
- Числа мають бути справжніми цілими (`3`, а не `3.0`, `"3"` чи `true`): `bid.value`, `turn_seconds`, `dark_multiplier`, `extra_mode_deals`, `max_cards`.
- Повільний клієнт: якщо надсилання стану одному сокету триває > 3 с, сервер закриває цей сокет (клієнт має перепідключитися).

Коди закриття WebSocket:

| Код | Коли | Що робити клієнту |
|---|---|---|
| `4004` | невідома кімната або недійсний `token` (перед закриттям приходить `error` «Сесія недійсна») | не перепідключатись; забути сесію кімнати |
| `4001` | хост видалив тебе з кімнати | не перепідключатись; повернутися на головну |

### Клієнт → сервер

```jsonc
{"type": "set_config", "config": MatchConfig}   // лише хост, лише в лобі
{"type": "add_bot"}                             // лише хост, лобі; бот-евристика (простий «розумний» гравець)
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
{"type": "error", "message": "Зараз не ваш хід"}   // завжди українською
```

## Типи

```ts
type RoomState = {
  code: string
  game_id: GameId                  // v3: яка гра в кімнаті (не змінюється)
  me: string                       // мій player_id
  host_id: string
  status: "lobby" | "playing" | "finished"
  config: MatchConfig
  players: { id: string; name: string; seat: number; is_bot: boolean; user_id: string | null; connected: boolean }[]  // сортовано за seat
  game: GameView | null            // null у лобі; форма залежить від game_id (для "shanta" — нижче)
  server_now: number               // unix ms на сервері в момент відправки — для корекції розбіжності годинників
                                   // (дедлайн у локальному часі ≈ turn_deadline - server_now + Date.now())
}

type MatchConfig = {
  modes: ModeType[]                // увімкнені режими по порядку; за замовч. всі 5
  max_deal_repeats: "once" | "per_player"   // скільки разів грається роздача з X карт у Стандарті (за замовч. "per_player")
  extra_mode_deals: number | "per_player"  // роздач у кожному додатковому режимі: 1..12 або N гравців (за замовч. "per_player")
  dark_multiplier: number          // 2
  turn_seconds: number             // 0 = без таймера; за замовч. 45
  max_cards: number | null         // максимум карт X (1–18); null = усі (36 // N); за замовч. null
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
  turn_deadline: number | null     // unix ms (годинник сервера), коли буде автохід; також коли таймер вимкнено, а гравець офлайн (60 с)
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
- Таймер: коли `turn_deadline` минув — автохід (правила §9): найменше дозволене замовлення; найнижча дозволена
  **некозирна** карта (козир — лише якщо інших немає); 7♠ — лише якщо нічого іншого: заходом «Старший козир»
  (без козиря — «Старша ♥»), у чужій взятці — «Злити».
- Таймер вимкнено (`turn_seconds = 0`), а гравець, чий хід, офлайн: через **60 с** сервер робить за нього автохід
  (`turn_deadline` показує цей момент). Якщо він повернувся раніше — очікування скасовується.
- Хост: якщо хост офлайн у лобі чи після фіналу довше ~10 с, хост переходить до наступного підключеного гравця
  за порядком місць (`host_id` у новому `state`). Старий хост, повернувшись, — звичайний гравець. Під час гри хост не змінюється.

## Стікерпак

Id стікерів (сервер приймає лише їх): `yes` «Є!», `lol` «Ха-ха», `wow` «Ого!», `cry` «Недобір…», `sweat` «Перебір», `seven` «7♠ моя»,
`dark` «Темню», `trump` «Козир!», `hurry` «Ну ходи вже», `clap` «Респект», `facepalm` «Ой-йой», `luck` «Щастить!».
Додаючи стікер — онови `STICKERS` у `backend/app/rooms.py` і пак у фронтенді.

---

# Акаунти та історія ігор (v2)

Вхід — логін + пароль, без підтверджень. Сервер видає **токен сесії** (`auth_token`), клієнт зберігає його в
`localStorage["shanta:auth"]` і шле в кожному REST-запиті: `Authorization: Bearer <auth_token>`.
Створювати кімнату й приєднуватись можна **лише залогіненим** (інакше 401). Токен кімнати (`token`) і WebSocket — як раніше.

Помилки: `{"detail": "текст українською"}`; 400 — валідація, 401 — не залогінений/невірний/застарілий токен,
403 — немає доступу, 404 — не знайдено, 409 — логін зайнятий, 422 — некоректне тіло запиту, 429 — ліміт.

Токен сесії діє **180 днів** від входу; після цього — 401 «Сесія застаріла, увійди знову» (потрібно увійти заново).

Ліміти (429):
- вхід: 8 невдалих спроб на **логін** за 5 хв (з будь-яких IP; пробіли й регістр не обходять ліміт) і 30 невдалих спроб з одного IP за 5 хв;
  логін довший за 64 символи одразу → 401;
- реєстрація: 10 акаунтів з одного IP за годину;
- кімнати: до 5 незавершених кімнат, де ти хост.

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
  game_id: GameId              // v3; старі записи — "shanta"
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
| POST | `/api/rooms` | `{game_id?}` (v3) | `{code, player_id, token, game_id}` · ім'я гравця = `display_name` |
| POST | `/api/rooms/{code}/join` | — | `{code, player_id, token, game_id}`. Якщо ти **вже** в цій кімнаті — повертає твою існуючу сесію (можна перепідключитися з іншого пристрою навіть під час гри) |

Правила: логін 3–20 символів (літери будь-якої мови, цифри, `_`, `.`, `-`), регістр не важливий для унікальності;
логін нормалізується (Unicode NFKC: напр. повноширинні `ｍａｘ` → `max`), має містити хоча б одну літеру чи цифру
(`...` не можна) і не може змішувати латиницю з кирилицею (захист від двійників `maкс`/`макс`).
Ці правила — лише для **нових** реєстрацій; старі акаунти входять як раніше.
Пароль 6–128 символів; `display_name` 1–24 символи (за замовчуванням = логін), без керівних/невидимих символів
(дозволено лише ZWJ U+200D для емодзі) і не більше 2 діакритичних знаків поспіль.
`stats.avg_place` / `avg_score` округлюються «до більшого» на половині (3.25 → 3.3).

`RoomState.players[]` отримує поле `user_id: string | null`.

Партія зберігається в історію автоматично, коли переходить у `finished` (для всіх людей у ній; боти — лише як суперники в таблиці).

## Меми (приватні реакції з фото друзів)

Фото **ніколи не лежать у git** (`assets/memes/` у .gitignore). Обробка: `backend/scripts/make_memes.py`,
завантаження на сервер: `backend/scripts/upload_memes.py` (потрібен `ADMIN_TOKEN`). Картинки зберігаються в БД.
Адмін-API (`/api/admin/*`, заголовок `X-Admin-Token`) прихований: без правильного токена будь-який метод отримує
`404 {"detail": "Not Found"}`, як неіснуючий маршрут; у схемі OpenAPI його немає. `/docs`, `/redoc`, `/openapi.json`
доступні лише з `DEV_DOCS=1`.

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


---

# Платформа ігор (v3)

## Ідея
Один акаунт, багато ігор. Головна — каталог ігор; обираєш гру → сторінка гри (створити кімнату, правила, твоя
статистика й історія саме цієї гри). Код кімнати глобальний: приєднання за кодом / посиланням `/r/CODE`
відкриває кімнату тієї гри, якій вона належить.

`GameId` — рядок-ідентифікатор модуля гри: `"shanta"` (згодом інші). Бекенд: `backend/games/<id>/`,
фронтенд: `frontend/src/games/<id>/`. Як додати гру — `docs/adding-a-game.md`.

## REST

| Метод | Шлях | Тіло | Відповідь |
|---|---|---|---|
| GET | `/api/catalog` | — | `CatalogGame[]` — усі зареєстровані ігри (без авторизації) |
| POST | `/api/rooms` | `{game_id?: GameId}` | `{code, player_id, token, game_id}`; без тіла / без `game_id` → `"shanta"` (сумісність) |
| GET | `/api/rooms/{code}` | — | `{code, game_id, status, player_count, max_players}` |
| GET | `/api/me` | — | `{user, stats, stats_by_game: Record<GameId, Stats>}` — `stats` = усі ігри разом; у `stats_by_game` є **кожна** зареєстрована гра (нулі / `null`, якщо ще не грав) |
| GET | `/api/me/games?limit&offset&game_id?` | — | `{items: GameSummary[], total}`; `game_id` фільтрує за грою; невідомий `game_id` → порожній список (не 404) |
| GET | `/api/me/rooms` | — | як раніше + поле `game_id` у кожній кімнаті; `deal` — прогрес матчу з `Match.progress()` (для Шанти `{index, total}` роздач) |
| POST | `/api/rooms/{code}/join` | — | як раніше + `game_id` |

```ts
type GameId = string                 // "shanta"

type CatalogGame = {
  id: GameId
  title: string                      // "Шанта"
  tagline: string                    // коротко, 1 рядок
  min_players: number
  max_players: number
  available: boolean                 // false — «скоро», кімнату створити не можна (409)
}
```

`GameSummary` отримує `game_id: GameId`. Поля `deals_total`, `modes`, `schedule`, `history`, `config` лишаються
(їхній зміст визначає гра; для Шанти — як описано вище). Старі записи історії без гри вважаються `"shanta"`.

## WebSocket (загальне для всіх ігор)

Платформа сама обробляє: `set_config` (зміст `config` валідує модуль гри), `add_bot`, `remove_player`, `start`,
`back_to_lobby`, `react`, `pong` (див. «Пінг»). **Усі інші** типи повідомлень передаються модулю гри кімнати
(для Шанти — `bid`, `play`; список — `GameModule.message_types`). Невідомий для гри тип → `error`
«Невідомий тип повідомлення»; тип гри, надісланий у лобі (матчу ще нема), → «Гра не почалась».
Якщо `game.seats` — масив об'єктів із полем `seat`, платформа додає кожному `player_id`; `game.turn_deadline` додається завжди.
Межі кількості гравців (`start`, приєднання) — з `min_players`/`max_players` гри.

## Модуль гри (бекенд)

Кожна гра реєструється в `backend/games/registry.py` об'єктом, що реалізує `GameModule`
(`backend/games/base.py`): метадані каталогу, `default_config()/config_from_dict()`, `create_match(n, config)`.
Матч реалізує `Match`: `view(seat)`, `finished`, `scores`, `apply(seat, msg)`, `next_step()` (пауза → `advance()`,
або чий хід), `bot_action(seat, rng)`, `auto_action(seat)`, `progress()`, `history_record()` (що зберегти в історію).
У БД гра партії — колонка `games.game_type` (міграція додає її до старих баз зі значенням `"shanta"`).
Таймери, боти, офлайн-автохід, хост і збереження історії — спільні в `app/rooms.py`.

---

# Говно (`game_id: "govno"`)

Правила — `docs/rules/govno.md`. Гра на реакцію: на свою колоду ти не дивишся, кидаєш верхню карту; при збігу всі б'ють по стопці.

## Пінг (платформа, для всіх ігор)

Сервер кожні ~3 с шле кожному сокету `{"type": "ping", "t": <server ms>}`; клієнт **одразу** відповідає
`{"type": "pong", "t": <те саме t>}`. Сервер тримає згладжений RTT кожного гравця. Ігри на реакцію
віднімають від часу отримання натискання `RTT / 2` (компенсація затримки). Недійсний `pong` ігнорується без `error`.
`t` — ціле число з того самого `ping`, на цей самий сокет; повтор, чужий або застарілий `t` ігноруються.
RTT — експоненційне згладжування по всіх сокетах гравця; один вимір обмежено 1000 мс (компенсація ≤ 500 мс).
Перший `ping` — через ~0.5 с після підключення.

## Налаштування

```ts
type GovnoConfig = { turn_seconds: number }   // 0 = без таймера, або 5..60; за замовч. 10
```

## Клієнт → сервер

```jsonc
{"type": "throw"}   // кинути верхню карту своєї колоди (лише в свій хід, фаза "playing")
{"type": "slap"}    // рука на стопку (будь-коли, поки ти в грі; на порожній стіл, повторна в тій самій реакції
                    // чи під час collect — ігнорується; від того, хто вже вийшов, — error)
```

## Стан (`RoomState.game` для govno)

```ts
type GovnoView = {
  phase: "playing" | "reaction" | "collect" | "finished"
  // playing  — чекаємо, поки turn_seat кине карту
  // reaction — був збіг, чекаємо руки всіх гравців у грі
  // collect  — ~1.5 с показуємо, хто забрав стопку (last_take), далі "playing"
  seq: number                      // +1 на кожну подію (кинута карта, рука, забрана стопка) — для анімацій
  turn_seat: number | null         // чий хід кидати (у playing)
  turn_deadline: number | null     // додає платформа: у playing — дедлайн кидка (якщо таймер увімкнено і кидає людина),
                                   // у reaction — дедлайн руки (якщо таймер увімкнено); інакше null
  pile: CardCode[]                 // стопка на столі, знизу вгору (остання = верхня)
  match: "suit" | "rank" | "both" | null   // у reaction: чим збіглася верхня карта з попередньою
  slaps: number[]                  // у reaction: seats, що вже вдарили, у порядку (з компенсацією пінгу)
  seats: {
    seat: number
    player_id: string              // додає платформа
    card_count: number
    out: boolean                   // позбувся карт, вийшов
    place: number | null           // місце, коли вийшов (1 = перший); у finished — і програвшому (out: false)
  }[]
  last_take: {                     // остання забрана стопка (для анімації й підпису), інакше null
    seq: number
    seat: number                   // хто забрав
    count: number
    reason: "last" | "false_slap"  // останній вдарив / хибна рука
  } | null
  can_throw: boolean               // мій хід кидати
  can_slap: boolean                // я в грі і ще не вдарив у цій реакції
  scores: number[]                 // за seat; у finished: N − місце
  places: number[] | null          // у finished: місце кожного seat
}
```

Історія (`GameSummary` для govno): `deals_total = 0`, `modes = []`, `history` — список забраних стопок
`{seat, count, reason}`, `config` — GovnoConfig.
