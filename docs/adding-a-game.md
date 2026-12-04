# Як додати нову гру

Платформа (акаунти, кімнати, лобі, хост, боти, таймер ходу, офлайн-автохід, стікери, історія, статистика) —
спільна. Гра — це модуль `backend/games/<id>/` + один рядок у реєстрі. `backend/app/rooms.py` **не змінюється**.
Контракт: `backend/games/base.py`, протокол — `docs/protocol.md`, розділ «Платформа ігор (v3)».
Приклад повної реалізації — Шанта (`backend/games/shanta/module.py`); гра на реакцію з одночасними діями —
«Говно» (`backend/games/govno/`); мінімальна гра — фейкова «Старша карта» у `backend/tests/test_platform.py`.

## Бекенд

1. **Правила.** Спершу `docs/rules/<id>.md` — джерело правди. Будь-яка зміна правил: документ → код → тест.

2. **Рушій.** `backend/games/<id>/` — чистий синхронний Python без I/O (як `games/shanta/match.py`).
   Помилки ходу — `games.base.GameError` з українським текстом (його бачить гравець як є).
   Ніколи не вставляй у текст помилки сирий ввід клієнта.

3. **Матч** (`games.base.Match`, структурний протокол — успадковувати не обов'язково):

   | Член | Що робить |
   |---|---|
   | `scores: list[int]` | очки за місцями (seat 0..n-1) — для історії, місць і `/api/me/rooms` |
   | `finished: bool` | матч завершено → кімната `finished`, партія зберігається |
   | `turn_seat: int \| None` | чий хід зараз (None — пауза / кінець) |
   | `view(seat \| None) -> dict` | стан для гравця (None — глядач). Не розкривай чужі карти! Якщо є `seats: [{seat, ...}]`, платформа додасть `player_id`; `turn_deadline` додається завжди |
   | `apply(seat, msg, *, at_ms)` | розбір і валідація повідомлень гри (`msg["type"]` ∈ `message_types`); суворі типи — `strict_int`/`opt_str` з `games.base`. `at_ms` — серверний час отримання (unix ms) мінус половина згладженого пінгу гравця (для ігор на реакцію; іншим — ігнорувати). Клієнтському часу не довіряй |
   | `next_step() -> Step` | `Step.pause(сек)` → платформа почекає й викличе `advance()`; `Step.turn(seat)` → чий хід (бот / таймер / офлайн); `Step.concurrent(seats, key, bot_delay)` → кілька гравців діють одночасно (див. нижче); `NO_STEP` — нічого |
   | `advance()` | продовжити після паузи (показ взятки, підсумки раунду) |
   | `bot_action(seat, rng, *, at_ms)` | хід бота (`at_ms` — серверний час дії) |
   | `auto_action(seat, *, at_ms)` | хід за гравця, коли сплив таймер або він офлайн |
   | `progress() -> dict \| None` | прогрес для списку кімнат, напр. `{"index": 3, "total": 10}` |
   | `history_record() -> dict` | що зберегти: будь-які з `deals_total, modes, config, schedule, history` (решта — порожні) |

4. **Модуль** — підклас `games.base.GameModule`:
   ```python
   class MyGame(GameModule):
       id = "durak"                      # GameId, ≤ 32 символи, латиниця
       title = "Дурень"
       tagline = "Один рядок для каталогу"
       min_players = 2
       max_players = 6
       available = True                  # False — у каталозі як «скоро», кімнату не створити (409)
       message_types = frozenset({"attack", "defend"})  # не можна: set_config/add_bot/remove_player/start/back_to_lobby/react/pong

       def default_config(self): ...
       def config_from_dict(self, d): ...    # будь-яке JSON-значення; GameError українською
       def config_to_dict(self, config): ... # за замовч. config.to_dict()
       def turn_seconds(self, config): ...   # 0 = таймер вимкнено; за замовч. config.turn_seconds
       def create_match(self, players, config): ...
   ```
   Паузи (скільки показувати взятку тощо) — константи модуля гри, не платформи.

   **Одночасні дії** (`Step.concurrent`, напр. «рука на стопку» в Говні). `seats` — хто ще має діяти, `key` —
   ідентифікатор «вікна» (поки він той самий, платформа тримає час початку вікна й затримки ботів),
   `bot_delay` — діапазон затримки реакції бота (сек). Для кожного seat зі списку: бот → `bot_action` через свою
   затримку (кидається раз на вікно); людина офлайн → `auto_action` одразу; людина онлайн при увімкненому таймері →
   `auto_action`, коли від початку вікна минуло `turn_seconds` (це й `turn_deadline`). Після кожної дії платформа
   знову питає `next_step()` — повертай лише тих, на кого ще чекаємо. Зміна присутності гравця зі списку
   перепланує вікно.

   **Пінг.** Платформа шле кожному сокету `ping` кожні ~3 с і сама обробляє `pong` (до гри він не доходить),
   тримає згладжений RTT гравця (`Player.rtt_ms`) — з нього рахується `at_ms`.

5. **Реєстр** — один рядок у `backend/games/registry.py`:
   ```python
   GAMES: dict[str, GameModule] = {g.id: g for g in (SHANTA, GOVNO, DURAK)}
   ```
   Після цього гра є в `GET /api/catalog`, кімнату створює `POST /api/rooms {game_id}`,
   історія/статистика — з `game_id` (колонка `games.game_type`).

6. **Протокол.** Додай у `docs/protocol.md` розділ гри: форма `config`, `game` (view) і повідомлення гри.

7. **Тести** у `backend/tests/` (`cd backend && uv run pytest`):
   - правила рушія (кожен пункт `docs/rules/<id>.md`);
   - `apply()` на смітті: не той тип, `bool`/`float`/рядок замість числа, хід не в свою чергу;
   - повна партія ботами до `finished` (як `test_fake_game_bot_selfplay`);
   - наскрізно через WebSocket: кімната з `game_id` → старт → ходи → `finished` → запис в історії з `game_id`.

## Фронтенд

Спільні екрани (каталог `/`, сторінка гри `/play/<id>`, кімната `/r/CODE`, лобі, профіль, історія `/games/:id`)
**не змінюються** — вони малюють гру через її визначення з реєстру. Контракт: `frontend/src/games/types.ts`
(`GameDefinition`), приклад — Шанта (`frontend/src/games/shanta/`).

1. **Типи протоколу.** `frontend/src/games/<id>/protocol.ts`: `config`, `game` (view), повідомлення гри і
   `type MyRoom = RoomState<MyView, MyConfig>` (як `ShantaRoom`). Спільні типи — у `src/protocol.ts`, їх не чіпай.
   Повідомлення гри шли через `useGame().send({ type: 'attack', ... })` — платформа передає їх модулю гри.

2. **Частини гри** — кожна в окремому файлі з `export default`, вантажаться ліниво (окремий chunk):
   - `Table` — екран партії, `{ room: MyRoom }`;
   - `Final` — підсумки, `{ room: MyRoom }`;
   - `LobbySettings` — налаштування хоста в лобі, `LobbySettingsProps<MyConfig>` (`config, editable, players, wide, onChange`);
   - `Rules` — повні правила (у шторці на сторінці гри, у лобі й у грі);
   - `HistoryDetail` — тіло сторінки завершеної партії під спільним п'єдесталом, `{ game: GameDetail<...> }`.

   Для столу є спільний набір: `components/cards/*` (карти, сорочки), `components/table/*` (рука `Hand`,
   геометрія місць, `TurnRing`/`TurnGlow`, реакції-стікери, роздача `DealAnimation`, скелетон), `components/ui/*`,
   `lib/turnAttention` («Твій хід»), `lib/cards` (колода 36 карт). Правила й компоненти, специфічні для гри, —
   лише в `games/<id>/`.

3. **Визначення гри** — `frontend/src/games/<id>/index.tsx`:
   ```tsx
   export const durak = defineGame<DurakView, DurakConfig, DurakGameDetail>({
     id: 'durak',                       // = id на бекенді
     title: 'Дурень',
     tagline: 'Один рядок для каталогу',
     players: { min: 2, max: 6 },       // запасне; /api/catalog має пріоритет
     facts: ['Колода 36 карт'],         // чипи на плитці та сторінці гри
     accent: 'var(--color-ava-4)',      // лише токени теми з src/index.css
     howTo: ['…', '…'],                 // «Як грати» — 3–4 короткі речення
     roundWord: 'Раунд',                // «Раунд 3 з 10» в активних кімнатах
     Art: DurakArt,                     // обкладинка (віяло карт), пропси GameArtProps: w, live, intro, active
     Mark: DurakMark,                   // крихітний значок для бейджів гри
     SummaryChips: DurakChips,          // необов'язково: чипи на картці історії
     Rules: lazyPart(() => import('./Rules')),
     LobbySettings: lazyPart(() => import('./Settings')),
     Table: lazyPart(() => import('./Table')),
     Final: lazyPart(() => import('./Final')),
     HistoryDetail: lazyPart(() => import('./HistoryDetail')),
     room: {                            // синхронні хуки для спільного стору кімнати
       roundKey: (g) => g.round,        // зміна → нова роздача (dealSeq, анімація роздачі)
       selectable: (g) => (g.my_turn ? g.hand : []),  // яку вибрану карту не скидати
       isFinished: (g) => g.phase === 'finished',
     },
   })
   ```
   `Art`, `Mark`, `SummaryChips` потрапляють у стартовий бандл — тримай їх легкими (без імпорту столу).

4. **Реєстр** — один рядок у `frontend/src/games/registry.ts`: `GAME_LIST = [shanta, durak]`. Після цього
   гра з'являється в каталозі (плитка з морфом у сторінку гри), у вкладках профілю, бейджах кімнат та історії.
   Доступність (`available`) і межі гравців бере з `GET /api/catalog`.

5. **Mock (необов'язково).** `?mock=1` імітує Шанту і Говно (`src/mock/*`; Говно — `src/mock/govno.ts`).
   Щоб клацати нову гру без бекенда — додай її в `CATALOG` у `src/mock/backend.ts` і власну логіку кімнати
   (за зразком `src/mock/govno.ts`).

6. **Перевірка:** `cd frontend && npm run typecheck && npm run build` — у виводі білда має з'явитися окремий
   chunk столу гри. Переглянь каталог, `/play/<id>`, лобі, стіл і фінал на телефоні та десктопі.
