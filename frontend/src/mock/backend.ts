// DEV-ONLY mock backend (loaded lazily with `?mock=1`). Simulates REST + WebSocket with bots.
//
// Scenes (`&scene=`): lobby (default) · bidding · playing · seven · follow7 · seven_trump · dark · deal_complete ·
// final · two · six · stickers (sticker gallery). Add `&freeze=1` to stop bots/timers (static screenshots), `&n=5` to change
// the number of players in game scenes, `&ts=3` to set the turn timer (auto-move when it runs out).
import type { Backend, Connection, ConnectionHandlers } from '../api/types'
import { ApiError } from '../api/types'
import type { ActiveRoom, ClientMessage, MatchConfig, PlayerInfo, RoomInfo, SessionResponse } from '../protocol'
import { DEFAULT_CONFIG, MockMatch, roomState, sortHand } from './engine'
import { STICKERS } from '../components/stickers'
import { mockMemeIds, mockMemes } from './memes'
import { accounts, currentUser, placesOf, saveGame, type StoredGame } from './accounts'
import type { User } from '../protocol'

const BOT_NAMES = ['Остап', 'Марічка', 'Тарас', 'Соломія', 'Богдан', 'Ярина']
const params = new URLSearchParams(location.search)
const scene = params.get('scene') ?? sessionStorage.getItem('shanta:mock:scene') ?? 'lobby'
if (params.get('scene')) sessionStorage.setItem('shanta:mock:scene', scene)
const freeze = params.get('freeze') === '1'
const sceneN = Number(params.get('n')) || 0
const sceneTurnSeconds = params.has('ts') ? Number(params.get('ts')) : null

const rand = (a: number, b: number) => a + Math.random() * (b - a)
let idSeq = 1

class MockRoom {
  code: string
  players: PlayerInfo[] = []
  tokens = new Map<string, string>()
  hostId = ''
  config: MatchConfig = { ...DEFAULT_CONFIG, modes: [...DEFAULT_CONFIG.modes] }
  status: 'lobby' | 'playing' | 'finished' = 'lobby'
  match: MockMatch | null = null
  client: { me: string; h: ConnectionHandlers } | null = null
  timers: ReturnType<typeof setTimeout>[] = []

  constructor(code: string) {
    this.code = code
  }

  addPlayer(name: string, bot = false, userId: string | null = null) {
    const id = `p${idSeq++}`
    const token = `t-${id}-${Math.random().toString(36).slice(2)}`
    this.players.push({ id, name, seat: this.players.length, is_bot: bot, connected: bot, user_id: bot ? null : userId })
    this.tokens.set(token, id)
    if (!this.hostId) this.hostId = id
    return { id, token }
  }

  clearTimers() {
    this.timers.forEach(clearTimeout)
    this.timers = []
  }
  later(ms: number, fn: () => void) {
    if (freeze) return
    this.timers.push(setTimeout(fn, ms))
  }

  broadcast() {
    if (!this.client) return
    const st = roomState(this.code, this.client.me, this.hostId, this.status, this.config, this.players, this.match)
    const c = this.client
    setTimeout(() => c.h.onMessage({ type: 'state', state: structuredClone(st) }), 0)
  }

  error(message: string) {
    const c = this.client
    if (c) setTimeout(() => c.h.onMessage({ type: 'error', message }), 0)
  }

  start() {
    this.status = 'playing'
    this.match = new MockMatch(this.players.length, this.config)
    this.tick()
  }

  saved = false
  startedAt = new Date().toISOString()
  /** Save the finished match to the (mock) history of every human in it — like the server does. */
  record() {
    if (this.saved || !this.match) return
    this.saved = true
    saveGame(storedGame(this.match, this.players, this.config, this.code, this.startedAt))
  }

  /** Drive bots, timers and phase transitions after every change. */
  tick() {
    this.clearTimers()
    const m = this.match
    if (m) {
      if (m.phase === 'finished') {
        this.status = 'finished'
        this.record()
      }
      if (m.phase === 'trick_complete') this.later(1500, () => (m.advance(), this.tick()))
      else if (m.phase === 'deal_complete') this.later(5000, () => (m.advance(), this.tick()))
      else if (m.turn != null) {
        const p = this.players.find((x) => x.seat === m.turn)!
        if (p.is_bot) {
          m.deadline = null
          this.later(rand(700, 1300), () => {
            botAct(m, p.seat)
            this.tick()
          })
        } else if (this.config.turn_seconds > 0) {
          const ms = this.config.turn_seconds * 1000
          m.deadline = freeze ? Date.now() + ms * 0.6 : Date.now() + ms
          this.later(ms, () => {
            botAct(m, p.seat, true)
            this.tick()
          })
        } else m.deadline = null
      }
      if (m.turn != null && Math.random() < 0.06) {
        const bot = this.players.filter((p) => p.is_bot)[Math.floor(Math.random() * this.players.length)]
        if (bot) this.later(rand(300, 900), () => this.reaction(bot.id, Math.random() < 0.25 ? `meme:${mockMemeIds[Math.floor(Math.random() * mockMemeIds.length)]}` : STICKERS[Math.floor(Math.random() * STICKERS.length)].id))
      }
    }
    this.broadcast()
  }

  lastReaction = new Map<string, number>()
  reaction(pid: string, sticker: string) {
    const known = STICKERS.some((s) => s.id === sticker) || (sticker.startsWith('meme:') && mockMemeIds.includes(sticker.slice(5)))
    if (!known) return this.error('Невідомий стікер')
    const now = Date.now()
    if (now - (this.lastReaction.get(pid) ?? 0) < 800) return // server cooldown: spam silently dropped
    this.lastReaction.set(pid, now)
    const c = this.client
    if (c) setTimeout(() => c.h.onMessage({ type: 'reaction', player_id: pid, sticker }), 0)
  }

  handle(me: string, msg: ClientMessage) {
    const isHost = me === this.hostId
    const seat = this.players.find((p) => p.id === me)?.seat ?? -1
    try {
      switch (msg.type) {
        case 'set_config':
          if (!isHost || this.status !== 'lobby') throw new Error('Лише хост може змінювати налаштування')
          this.config = msg.config
          break
        case 'add_bot': {
          if (!isHost) throw new Error('Лише хост може додавати ботів')
          if (this.players.length >= 6) throw new Error('Кімната повна')
          const used = new Set(this.players.map((p) => p.name))
          this.addPlayer(BOT_NAMES.find((n) => !used.has(n)) ?? 'Бот', true)
          break
        }
        case 'remove_player':
          if (!isHost) throw new Error('Лише хост може видаляти гравців')
          this.players = this.players.filter((p) => p.id !== msg.player_id).map((p, i) => ({ ...p, seat: i }))
          break
        case 'start':
          if (!isHost) throw new Error('Лише хост може почати гру')
          if (this.players.length < 2) throw new Error('Потрібно 2–6 гравців')
          this.start()
          return
        case 'bid':
          this.match?.bid(seat, msg.value)
          break
        case 'play':
          this.match?.play(seat, msg.card, msg.seven_mode ?? null, msg.declared_suit ?? null)
          break
        case 'react':
          this.reaction(me, msg.sticker)
          return
        case 'back_to_lobby':
          if (!isHost) throw new Error('Лише хост')
          this.status = 'lobby'
          this.match = null
          break
      }
    } catch (e) {
      this.error(e instanceof Error ? e.message : 'Помилка')
      return
    }
    this.tick()
  }
}

function botAct(m: MockMatch, seat: number, timeout = false) {
  const bids = m.allowedBids(seat)
  if (bids) {
    const size = m.spec.size
    const target = Math.round(size / m.n + rand(-1, 1))
    const pick = timeout ? Math.min(...bids) : bids.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a))
    m.bid(seat, pick)
    return
  }
  const plays = m.legalPlays(seat)
  if (!plays?.length) return
  const regular = plays.filter((p) => p.card !== '7S')
  const p = timeout || Math.random() < 0.9 ? (regular.length ? regular : plays)[Math.floor(Math.random() * (regular.length || plays.length))] : plays[Math.floor(Math.random() * plays.length)]
  m.play(seat, p.card, p.seven_mode, p.declared_suit)
}

/** Advance synchronously with bots playing for everyone (incl. me) until `until` holds. */
function fastForward(m: MockMatch, until: () => boolean, limit = 5000) {
  for (let i = 0; i < limit && !until(); i++) {
    if (m.phase === 'trick_complete' || m.phase === 'deal_complete') m.advance()
    else if (m.phase === 'finished') return
    else if (m.turn != null) botAct(m, m.turn)
  }
}

const rooms = new Map<string, MockRoom>()

function setupScene(room: MockRoom, myId: string) {
  // Dev hook for screenshots: __mockSticker(playerIndex, stickerId) makes that player send a sticker.
  Object.assign(window, { __mockSticker: (i: number, id: string) => room.players[i] && room.reaction(room.players[i].id, id) })
  if (sceneTurnSeconds != null) room.config = { ...room.config, turn_seconds: sceneTurnSeconds }
  if (scene === 'lobby') {
    room.addPlayer('Остап', true)
    room.addPlayer('Марічка', true)
    return
  }
  const n = sceneN || (scene === 'two' ? 2 : scene === 'six' ? 6 : 4)
  for (let i = 1; i < n; i++) room.addPlayer(BOT_NAMES[i - 1], true)
  // put me at seat 1 so the "relative seating" path is exercised
  const meIdx = room.players.findIndex((p) => p.id === myId)
  const [mine] = room.players.splice(meIdx, 1)
  room.players.splice(Math.min(1, n - 1), 0, mine)
  room.players = room.players.map((p, i) => ({ ...p, seat: i }))
  const mySeat = room.players.find((p) => p.id === myId)!.seat
  room.status = 'playing'
  room.config = { ...room.config, max_deal_repeats: 'once' }
  const m = new MockMatch(n, room.config)
  room.match = m
  const x = Math.floor(36 / n)
  const maxDeal = x - 1 // index of the first X-card deal in Standard
  const prefill = () => {
    // fabricate some history so the scoreboard isn't empty
    for (let i = 0; i < maxDeal; i++) {
      m.startDeal(i, i % n)
      fastForward(m, () => m.phase === 'deal_complete')
      m.phase = 'deal_complete'
    }
  }

  switch (scene) {
    case 'bidding':
      prefill()
      m.startDeal(maxDeal, (mySeat + 1) % n)
      fastForward(m, () => m.turn === mySeat)
      break
    case 'playing':
    case 'two':
    case 'six':
      prefill()
      m.startDeal(maxDeal, (mySeat + 2) % n)
      fastForward(m, () => m.phase === 'playing' && m.turn === mySeat && m.trick.length >= Math.min(2, n - 1))
      break
    case 'seven':
    case 'follow7': {
      prefill()
      m.startDeal(maxDeal, scene === 'seven' ? mySeat : (mySeat + n - 1) % n)
      // make sure I hold 7♠
      const holder = m.hands.findIndex((h) => h.includes('7S'))
      if (holder !== mySeat) {
        const give = m.hands[mySeat][0]
        m.hands[holder] = sortHand(m.hands[holder].filter((c) => c !== '7S').concat(give))
        m.hands[mySeat] = sortHand(m.hands[mySeat].slice(1).concat('7S'))
      }
      fastForward(m, () => m.phase === 'playing' && m.turn === mySeat)
      break
    }
    case 'dark': {
      const idx = m.schedule.findIndex((s) => s.mode === 'dark')
      prefill()
      m.startDeal(idx, (mySeat + 1) % n)
      fastForward(m, () => m.turn === mySeat)
      break
    }
    case 'seven_trump': {
      // 7♠ turned up as the trump card → no trump this deal (rules §3.5)
      prefill()
      m.startDeal(maxDeal - 1, (mySeat + 1) % n)
      const holder = m.hands.findIndex((h) => h.includes('7S'))
      if (holder >= 0 && m.trumpCard) {
        m.hands[holder] = sortHand(m.hands[holder].filter((c) => c !== '7S').concat(m.trumpCard))
      }
      m.trumpCard = '7S'
      m.trump = null
      fastForward(m, () => m.turn === mySeat)
      break
    }
    case 'deal_complete':
      prefill()
      m.startDeal(maxDeal, mySeat)
      fastForward(m, () => m.phase === 'deal_complete')
      break
    case 'final':
      fastForward(m, () => m.phase === 'finished', 100000)
      room.status = 'finished'
      room.record()
      break
  }
}

export const mockBackend: Backend = {
  register: (username, password) => accounts.register(username, password, seedGames),
  login: accounts.login,
  logout: accounts.logout,
  me: accounts.me,
  updateMe: accounts.updateMe,
  myGames: accounts.myGames,
  game: accounts.game,
  memes: mockMemes.memes,
  memeImage: mockMemes.memeImage,
  async myRooms(): Promise<ActiveRoom[]> {
    const user = await authed()
    const mine = [...rooms.values()].filter((r) => r.status !== 'finished' && r.players.some((p) => p.user_id === user.id))
    const out: ActiveRoom[] = mine.map((r) => {
      const me = r.players.find((p) => p.user_id === user.id)!
      return {
        code: r.code,
        status: r.status === 'playing' ? 'playing' : 'lobby',
        players: r.players.map((p) => ({ name: p.name, is_bot: p.is_bot, user_id: p.user_id ?? null, connected: p.connected })),
        online: r.players.filter((p) => p.connected).length,
        deal: r.match ? { index: r.match.dealIndex + 1, total: r.match.schedule.length } : null,
        score: r.match ? (r.match.scores[me.seat] ?? 0) : null,
        last_activity: Date.now() / 1000 - 30,
      }
    })
    if (out.length) return out
    // Nothing open in this tab → one fake "you left mid-game" room (rejoining creates it).
    return [
      {
        code: 'DEMOR',
        status: 'playing',
        players: [
          { name: user.display_name, is_bot: false, user_id: user.id, connected: false },
          { name: 'Остап', is_bot: true, user_id: null, connected: true },
          { name: 'Соломія', is_bot: false, user_id: 'mock-friend', connected: true },
          { name: 'Марічка', is_bot: true, user_id: null, connected: true },
        ],
        online: 3,
        deal: { index: 7, total: 23 },
        score: 42,
        last_activity: Date.now() / 1000 - 12 * 60,
      },
    ]
  },

  async createRoom(): Promise<SessionResponse> {
    const user = await authed()
    const code = 'DEMO' + String.fromCharCode(65 + Math.floor(Math.random() * 26))
    const room = new MockRoom(code)
    rooms.set(code, room)
    const { id, token } = room.addPlayer(user.display_name, false, user.id)
    setupScene(room, id)
    return { code, player_id: id, token }
  },
  async joinRoom(code: string): Promise<SessionResponse> {
    const user = await authed()
    let room = rooms.get(code)
    if (!room) {
      // Unknown code in mock mode → create the room with this code and make me the host.
      room = new MockRoom(code)
      rooms.set(code, room)
      const { id, token } = room.addPlayer(user.display_name, false, user.id)
      setupScene(room, id)
      return { code, player_id: id, token }
    }
    // Already in this room → the existing session (v2).
    const existing = room.players.find((p) => p.user_id === user.id)
    if (existing) {
      const token = [...room.tokens].find(([, pid]) => pid === existing.id)?.[0]
      if (token) return { code, player_id: existing.id, token }
    }
    if (room.players.length >= 6) throw new ApiError(409, 'Кімната повна')
    const { id, token } = room.addPlayer(user.display_name, false, user.id)
    return { code, player_id: id, token }
  },
  async getRoom(code: string): Promise<RoomInfo> {
    const r = rooms.get(code)
    return { code, status: r?.status ?? 'lobby', player_count: r?.players.length ?? 0 }
  },
  connect(code: string, token: string, h: ConnectionHandlers): Connection {
    const room = rooms.get(code)
    const me = room?.tokens.get(token)
    if (!room || !me) {
      // Page reload in mock mode loses in-memory rooms: behave like the server (invalid session).
      setTimeout(() => {
        h.onMessage({ type: 'error', message: 'Сесія недійсна (mock: кімната зникла після перезавантаження)' })
        h.onFatal('invalid_session')
      }, 50)
      return { send: () => false, close: () => {} }
    }
    room.client = { me, h }
    room.players = room.players.map((p) => (p.id === me ? { ...p, connected: true } : p))
    setTimeout(() => {
      h.onStatus('open')
      room.tick()
    }, 120)
    return {
      send(msg) {
        room.handle(me, msg)
        return true
      },
      close() {
        room.client = null
        room.clearTimers()
      },
    }
  },
}

async function authed(): Promise<User> {
  await new Promise((r) => setTimeout(r, 120))
  return currentUser()
}

function storedGame(m: MockMatch, players: PlayerInfo[], config: MatchConfig, code: string, startedAt: string): StoredGame {
  const places = placesOf(m.scores)
  return {
    id: `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    code,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    players_count: players.length,
    deals_total: m.schedule.length,
    modes: [...config.modes],
    config: structuredClone(config),
    schedule: m.schedule.map((d) => ({ mode: d.mode, hand_size: d.size })),
    history: structuredClone(m.history),
    players: players
      .map((p) => ({ seat: p.seat, name: p.name, user_id: p.user_id ?? null, is_bot: p.is_bot, score: m.scores[p.seat], place: places[p.seat] }))
      .sort((a, b) => a.place - b.place || a.seat - b.seat),
  }
}

/** A few finished games for a freshly registered mock user, so the profile has something to show. */
function seedGames(user: User) {
  const configs: Partial<MatchConfig>[] = [
    { modes: ['standard', 'no_trump', 'plus', 'minus', 'dark'] },
    { modes: ['plus', 'minus'], extra_mode_deals: 2 },
    { modes: ['standard', 'dark'], max_deal_repeats: 'per_player' },
    { modes: ['no_trump', 'plus', 'minus', 'dark'], extra_mode_deals: 3 },
    { modes: ['standard', 'no_trump', 'plus', 'minus', 'dark'] },
  ]
  const counts = [4, 3, 5, 2, 6]
  configs.forEach((c, k) => {
    const n = counts[k]
    const config: MatchConfig = { ...DEFAULT_CONFIG, ...c, modes: [...(c.modes ?? DEFAULT_CONFIG.modes)] }
    const players: PlayerInfo[] = Array.from({ length: n }, (_, i) => ({
      id: `s${k}${i}`,
      name: i === 0 ? user.display_name : k === 1 && i === 1 ? 'Оксана' : BOT_NAMES[(i + k) % BOT_NAMES.length],
      seat: i,
      is_bot: !(i === 0 || (k === 1 && i === 1)),
      connected: true,
      user_id: i === 0 ? user.id : k === 1 && i === 1 ? 'u-friend' : null,
    }))
    const m = new MockMatch(n, config)
    fastForward(m, () => m.phase === 'finished', 200000)
    const started = Date.now() - [0.3, 5, 26, 30, 24 * 9][k] * 3600_000
    const g = storedGame(m, players, config, `SEED${'ABCDE'[k]}`, new Date(started).toISOString())
    g.finished_at = new Date(Math.min(Date.now() - 4 * 60_000, started + (20 + k * 7) * 60_000)).toISOString()
    saveGame(g)
  })
}
