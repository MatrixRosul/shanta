// DEV-ONLY mock of the v2 account API (auth, /me, game history). Persists in localStorage so a reload keeps you
// logged in (unlike mock rooms, which live in memory).
import { AUTH_TOKEN_KEY } from '../api/config'
import { ApiError } from '../api/types'
import { useAuth } from '../store/auth'
import type { AuthResponse, GameDetail, GameId, GamePlayer, GameSummary, MeResponse, Stats, User } from '../protocol'

interface StoredUser extends User {
  password: string
}
/** A finished game as stored once for everybody; per-viewer fields are filled on read. */
export type StoredGame = Omit<GameDetail, 'my_seat' | 'my_score' | 'my_place' | 'players'> & {
  players: Omit<GamePlayer, 'is_me'>[]
}

const K_USERS = 'shanta:mock:users'
const K_TOKENS = 'shanta:mock:tokens'
const K_GAMES = 'shanta:mock:games'

const load = <T>(k: string, d: T): T => {
  try {
    const raw = localStorage.getItem(k)
    return raw ? (JSON.parse(raw) as T) : d
  } catch {
    return d
  }
}
const save = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v))

const USERNAME = /^[\p{L}\p{N}_.-]{3,20}$/u
const pub = ({ password: _pw, ...u }: StoredUser): User => u
const delay = () => new Promise((r) => setTimeout(r, 180 + Math.random() * 220))

const failures: number[] = []

function issue(user: StoredUser): AuthResponse {
  const token = `mock-${user.id}-${Math.random().toString(36).slice(2)}`
  const tokens = load<Record<string, string>>(K_TOKENS, {})
  tokens[token] = user.id
  save(K_TOKENS, tokens)
  return { auth_token: token, user: pub(user) }
}

/** The logged-in mock user, or 401 (like the server). */
export function currentUser(): User {
  const token = localStorage.getItem(AUTH_TOKEN_KEY)
  const id = token ? load<Record<string, string>>(K_TOKENS, {})[token] : undefined
  const u = id ? load<StoredUser[]>(K_USERS, []).find((x) => x.id === id) : undefined
  if (!u) {
    setTimeout(() => useAuth.getState().expire(), 0) // like the real REST client on 401
    throw new ApiError(401, 'Увійди, щоб продовжити')
  }
  return pub(u)
}

export function placesOf(scores: number[]): number[] {
  return scores.map((s) => 1 + scores.filter((o) => o > s).length)
}

function view(g: StoredGame, userId: string): GameDetail {
  g = { ...g, game_id: g.game_id ?? 'shanta' } // stored before v3
  const mine = g.players.find((p) => p.user_id === userId)
  if (!mine) throw new ApiError(403, 'Ти не грав у цій партії')
  return {
    ...g,
    my_seat: mine.seat,
    my_score: mine.score,
    my_place: mine.place,
    players: g.players.map((p) => ({ ...p, is_me: p.user_id === userId })),
  }
}

function summary(d: GameDetail): GameSummary {
  const { config: _c, schedule: _s, history: _h, ...rest } = d
  return rest
}

export function saveGame(g: StoredGame) {
  const all = load<StoredGame[]>(K_GAMES, [])
  all.push(g)
  save(K_GAMES, all)
}

function stats(userId: string, gameId?: GameId): Stats {
  const mine = load<StoredGame[]>(K_GAMES, [])
    .filter((g) => !gameId || (g.game_id ?? 'shanta') === gameId)
    .map((g) => g.players.find((p) => p.user_id === userId))
    .filter((p): p is NonNullable<typeof p> => !!p)
  if (!mine.length) return { games_played: 0, wins: 0, best_score: null, avg_score: null, avg_place: null }
  const sum = (f: (p: (typeof mine)[number]) => number) => mine.reduce((a, p) => a + f(p), 0)
  return {
    games_played: mine.length,
    wins: mine.filter((p) => p.place === 1).length,
    best_score: Math.max(...mine.map((p) => p.score)),
    avg_score: Math.round(sum((p) => p.score) / mine.length),
    avg_place: Math.round((sum((p) => p.place) / mine.length) * 10) / 10,
  }
}

export const accounts = {
  async register(username: string, password: string, seed: (u: User) => void): Promise<AuthResponse> {
    await delay()
    const name = username.trim()
    if (!USERNAME.test(name)) throw new ApiError(400, 'Логін: 3–20 символів — літери, цифри, _ . -')
    if (password.length < 6 || password.length > 128) throw new ApiError(400, 'Пароль: від 6 до 128 символів')
    const users = load<StoredUser[]>(K_USERS, [])
    if (users.some((u) => u.username.toLowerCase() === name.toLowerCase())) throw new ApiError(409, 'Цей логін уже зайнятий')
    const user: StoredUser = {
      id: `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      username: name,
      display_name: name,
      created_at: new Date().toISOString(),
      password,
    }
    save(K_USERS, [...users, user])
    seed(pub(user))
    return issue(user)
  },
  async login(username: string, password: string): Promise<AuthResponse> {
    await delay()
    const now = Date.now()
    while (failures.length && now - failures[0] > 60_000) failures.shift()
    if (failures.length >= 5) throw new ApiError(429, 'Забагато спроб входу. Зачекай хвилинку')
    const u = load<StoredUser[]>(K_USERS, []).find((x) => x.username.toLowerCase() === username.trim().toLowerCase())
    if (!u || u.password !== password) {
      failures.push(now)
      throw new ApiError(401, 'Невірний логін або пароль')
    }
    return issue(u)
  },
  async logout() {
    const token = localStorage.getItem(AUTH_TOKEN_KEY)
    const tokens = load<Record<string, string>>(K_TOKENS, {})
    if (token) delete tokens[token]
    save(K_TOKENS, tokens)
    return { ok: true }
  },
  async me(): Promise<MeResponse> {
    await delay()
    const user = currentUser()
    const mine = load<StoredGame[]>(K_GAMES, []).filter((g) => g.players.some((p) => p.user_id === user.id))
    const ids = [...new Set(mine.map((g) => g.game_id ?? 'shanta'))]
    return { user, stats: stats(user.id), stats_by_game: Object.fromEntries(ids.map((id) => [id, stats(user.id, id)])) }
  },
  async updateMe(display_name: string): Promise<{ user: User }> {
    await delay()
    const me = currentUser()
    const n = display_name.trim()
    if (n.length < 1 || n.length > 24) throw new ApiError(400, 'Ім’я: від 1 до 24 символів')
    const users = load<StoredUser[]>(K_USERS, []).map((u) => (u.id === me.id ? { ...u, display_name: n } : u))
    save(K_USERS, users)
    return { user: { ...me, display_name: n } }
  },
  async myGames(limit = 20, offset = 0, gameId?: GameId) {
    await delay()
    const me = currentUser()
    const mine = load<StoredGame[]>(K_GAMES, [])
      .filter((g) => g.players.some((p) => p.user_id === me.id))
      .filter((g) => !gameId || (g.game_id ?? 'shanta') === gameId)
      .sort((a, b) => b.finished_at.localeCompare(a.finished_at))
    return { items: mine.slice(offset, offset + limit).map((g) => summary(view(g, me.id))), total: mine.length }
  },
  async game(id: string): Promise<GameDetail> {
    await delay()
    const me = currentUser()
    const g = load<StoredGame[]>(K_GAMES, []).find((x) => x.id === id)
    if (!g) throw new ApiError(404, 'Гру не знайдено')
    return view(g, me.id)
  },
}

