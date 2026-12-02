# Шанта — frontend

Vite + React 19 + TypeScript (strict) + Tailwind CSS v4 + Motion (`motion/react`) + Zustand. Font: Nunito.
UI language: Ukrainian. Protocol: [`../docs/protocol.md`](../docs/protocol.md), rules: [`../docs/rules/shanta.md`](../docs/rules/shanta.md).

## Run

```bash
npm install
npm run dev          # http://localhost:5173, proxies /api and /ws (ws) to the backend
npm run build        # tsc --noEmit + production build into dist/
npm run typecheck
```

The dev proxy targets `http://localhost:8010` (override with `SHANTA_BACKEND=http://host:port npm run dev`).
In production set `VITE_API_URL` (e.g. `https://api.example.com`); REST goes to it and the WebSocket to the
same address with `ws`/`wss`. Without it the app uses its own origin.

## Mock mode (dev only, no backend needed)

Open `http://localhost:5173/?mock=1`. The flag sticks for the tab (`?mock=0` turns it off). A small in-browser
engine (`src/mock/`) plays bots, timers and phase transitions, so every screen and animation can be checked
without the server. It is loaded with a dynamic `import()` behind `import.meta.env.DEV`, so it is not in
production bundles.

Jump straight into a phase: open `/r/<ANY>?mock=1&scene=<scene>` and press "Приєднатися":

| scene | what you get |
|---|---|
| `lobby` (default) | lobby, you are host, 2 bots |
| `bidding` | 4 players, 9-card deal, your bid as the last bidder (forbidden bid shown) |
| `playing` / `two` / `six` | your move mid-trick; `two` = 2 players / 18 cards, `six` = 6 players |
| `seven` / `follow7` | you hold 7♠ and lead / follow (7♠ command sheet) |
| `seven_trump` | 7♠ turned up as the trump card → no trump this deal |
| `dark` | Тьомка bidding: hidden hand and trump |
| `deal_complete` | results overlay with counting deltas, then the next deal (deal animation) |
| `final` | finished match, celebration screen |
| `stickers` | sticker gallery: all 12 stickers at 120 / 96 / 64 px with their idle motion (`/?mock=1&scene=stickers`) |

Extra params: `&n=5` players, `&ts=3` turn timer seconds (auto-moves fast), `&freeze=1` stop bots/timers for
static screenshots. In any game scene, `__mockSticker(playerIndex, 'yes')` in the console makes that player
send a sticker. Mock rooms live in memory: a page reload drops them (you'll see the join form again).

## Structure

```
src/
  protocol.ts            typed mirror of docs/protocol.md
  api/                   REST client, WebSocket client (auto-reconnect, backoff), backend selector
  store/game.ts          Zustand store: room snapshot, connection status, toasts, reactions, deal sequencing
  lib/                   schedule.ts (client mirror of backend deal_schedule), cards helpers + labels, session storage, router, hooks, formatting
  components/cards/      SVG/CSS playing cards: face (pips, court cards, 7♠ foil), back, flip wrapper
  components/table/      table geometry, seats, hand fan, trick, deck+trump, deal animation, HUD,
                         bid panel, 7♠ sheet, deal results, reactions, rules cheat-sheet
  components/lobby/      player list, match settings (drag to reorder modes)
  components/modes.tsx   mode registry: label, letter, tint, hint and SVG icon for each of the 5 modes
  components/Roadmap.tsx match roadmap (strip on the table, full in the scoreboard, lobby preview)
  components/stickers/   «Шантик» sticker pack: base mascot, 12 illustrations, registry, dev gallery
  components/ui/         button, sheet (bottom sheet / dialog), toasts, connection banner, avatar, count-up
  screens/               Home, RoomScreen (join/connect + routing by status), Lobby, Game, Final
  mock/                  dev-only engine + fake backend
```

## Accounts (v2)

Login/registration (`/login`), profile (`/me`) and saved games (`/games/:id`) follow "Акаунти та історія ігор (v2)"
in `docs/protocol.md`. The auth token lives in `localStorage["shanta:auth"]` (`src/store/auth.ts`) and is sent as
`Authorization: Bearer …` on every REST call (`src/api/rest.ts`). Any 401 outside `/api/auth/*` clears the session and
opens `/login`; the page the user wanted (e.g. an invite `/r/CODE`) is remembered and opened after login. The player
name in rooms is the account's `display_name`. In mock mode `src/mock/accounts.ts` fakes the whole API (persisted in
localStorage); a new mock user gets 5 finished games, and finished mock matches are added to the history.

## Stickers

Reactions are stickers (`{"type":"react","sticker":"<id>"}` → `{"type":"reaction","player_id","sticker"}`).
Everything lives in `src/components/stickers/`:

- `Shantik.tsx` — the mascot (a chubby playing card): body, face (`eyes`, `mouth`, `brows`), `arms`/`legs` poses,
  slots for props (`behind`, `face`, `held`, `front`) and shared props (`Sparkle`, `Drop`, `MiniCard`, `Burst`).
  Colours come only from theme tokens via `P`. Everything is drawn in a 160×160 viewBox.
- `art.tsx` — the 12 illustrations, one small component each.
- `index.tsx` — **the registry** `STICKERS` (id → caption → art → ribbon colour → idle motion) and `<Sticker>`,
  which adds the die-cut cream border, drop shadow and caption ribbon.

To **add** a sticker: draw `FooArt` in `art.tsx`, add `{ id: 'foo', caption: '…', Art: FooArt, ribbon, idle }` to
`STICKERS`, and add the same id to `STICKERS` in `backend/app/rooms.py` (the server rejects unknown ids).
To **rename** a caption, change it in the registry only. Changing an **id** must be done in both places.
Check it with `?mock=1&scene=stickers`.

## How animations are derived

The server sends full snapshots; the UI diffs them:

- `deal_index` change (or lobby → game) bumps `dealSeq` in the store → backs fly from the stock to every seat
  in deal order from `first_seat` (≤ ~1.6 s total), my cards land and flip face-up, then the trump card slides
  out and flips. A snapshot received on (re)connect never animates a deal.
- New `trick[]` entries fly in from the player's seat (my card flies from where it was in my hand).
- `trick_complete` → the winning card is lifted and glows, then all cards sweep to the winner's seat.
- `hand_hidden` true → false (Тьомка) flips my hand face-up; trump `?` card flips to the real trump.
- Bids pop in as chips, turn rings drain until `turn_deadline`, deal results count up.
- `prefers-reduced-motion` is respected via `MotionConfig reducedMotion="user"`.

## Interaction

Tap a legal card to raise it, tap again (or drag it upwards) to play. Illegal cards are dimmed and inert.
For 7♠ with several variants a command sheet opens. Bids: number pad with the forbidden last-bid crossed out.

## Theme

All colours, radii and shadows are tokens in `src/index.css` (`@theme`): `dusk`/`night`/`surface` backgrounds,
`felt-*`, `panel`, `chip`, `line` (borders), `haze` (light overlays), `fg`/`fg-muted`, `accent-*` + `accent-fg`,
`card*`/`court-*`/`back-*`, `suit-*`, `win`/`loss`/`warn`, `ava-1..6` + `ava-fg`, `shade` (shadow tint),
`--radius-panel`, `--radius-btn`, `--shadow-*`. Components use them via Tailwind classes (`bg-chip`,
`text-fg/60`, `border-line/10`…) or `src/lib/theme.ts` helpers in inline styles. Change the theme in one place.

## Меми (private reactions)

- Main reactions in the picker: tab «Меми» first and opened by default; an explicit switch to «Стікери» is remembered for the session only (`sessionStorage["shanta:picker-tab"]`). If memes can't load, the picker falls back to «Стікери».
- `store/memes.ts` fetches `GET /api/memes` once per session after login, then each image via `fetch` + Bearer → blob → object URL (3 at a time). URLs live in memory only and are revoked when the auth token changes (logout / 401). Images never go to localStorage or the bundle; ids are never hardcoded.
- Reaction payload: `meme:<id>`. At the table (`MemePop` in `components/table/Reactions.tsx`) a meme pops near the sender's seat (~120px desktop / ~100px phone), caption ribbon below (2 lines max), ~3.2 s. If the image hasn't loaded yet the caption ribbon shows alone; unknown ids are ignored.
- Mock mode (`mock/memes.ts`): 3 generated SVG placeholders (no photos); bots sometimes react with them.

## Активні ігри (quick rejoin)

`components/rooms/ActiveRooms.tsx` reads `GET /api/me/rooms` (on mount, window focus, `visibilitychange`, every 60 s while visible; errors hide the block, skeleton only after 300 ms). Home shows prominent cards above create/join (a single `playing` room gets the amber "hero" style); Profile shows compact rows («Активні») above «Мої ігри». «Повернутися» → `joinRoom(code)` (server returns the same seat/token) → session saved → `/r/CODE`. A 404 on join drops the card; `/r/CODE` for a gone room shows «Цієї гри вже немає». Mock: one fake playing room `DEMOR` when no mock room is open.
