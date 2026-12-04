import type {
  ActiveRoom,
  AuthResponse,
  CatalogGame,
  GameId,
  GameDetail,
  GamesPage,
  Meme,
  MeResponse,
  RoomInfo,
  SessionResponse,
  User,
} from '../protocol'
import { authToken, useAuth } from '../store/auth'
import { API_BASE } from './config'
import { ApiError } from './types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  const token = authToken()
  try {
    res = await fetch(API_BASE + path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    })
  } catch {
    throw new ApiError(0, 'Немає зв’язку з сервером')
  }
  if (!res.ok) {
    let detail = ''
    // A non-JSON error page (proxy 502, static-host 404) is not our API speaking.
    const isJson = (res.headers.get('content-type') ?? '').includes('json')
    if (!isJson && (res.status >= 500 || res.status === 404 || res.status === 405)) throw new ApiError(res.status, UNAVAILABLE)
    try {
      const body = (await res.json()) as { detail?: unknown; message?: unknown }
      const d = body.detail ?? body.message
      if (typeof d === 'string') detail = d
    } catch {
      /* not json */
    }
    // 401 outside of the auth endpoints = our session is gone → back to login.
    if (res.status === 401 && !path.startsWith('/api/auth/')) useAuth.getState().expire()
    throw new ApiError(res.status, detail || defaultMessage(res.status, path))
  }
  return parseJson<T>(res)
}

const UNAVAILABLE = 'Сервер недоступний або повернув неочікувану відповідь. Спробуй пізніше'

/** Body → JSON; anything else (e.g. the SPA's index.html when the API URL is misconfigured) is a clear error. */
async function parseJson<T>(res: Response): Promise<T> {
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('json')) throw new ApiError(res.status, UNAVAILABLE)
  try {
    return (await res.json()) as T
  } catch {
    throw new ApiError(res.status, UNAVAILABLE)
  }
}

export function defaultMessage(status: number, path = '') {
  if (path.startsWith('/api/auth/')) {
    if (status === 401) return 'Невірний логін або пароль'
    if (status === 409) return 'Цей логін уже зайнятий'
    if (status === 429) return 'Забагато спроб. Зачекай хвилинку'
  }
  if (status === 401) return 'Увійди, щоб продовжити'
  if (status === 403) return 'Немає доступу'
  if (status === 404) return path.startsWith('/api/games') ? 'Гру не знайдено' : 'Кімнату не знайдено'
  if (status === 409) return 'Кімната повна або гра вже йде'
  if (status === 429) return 'Забагато запитів. Зачекай хвилинку'
  return `Помилка сервера (${status})`
}

/** Records from a pre-v3 server have no `game_id`: they are all Shanta. */
const withGame = <T extends { game_id?: GameId }>(x: T): T & { game_id: GameId } => ({ ...x, game_id: x.game_id ?? 'shanta' })

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const rest = {
  register: (username: string, password: string) => post<AuthResponse>('/api/auth/register', { username, password }),
  login: (username: string, password: string) => post<AuthResponse>('/api/auth/login', { username, password }),
  logout: () => post<{ ok: boolean }>('/api/auth/logout'),
  me: () => request<MeResponse>('/api/me').then((r) => ({ ...r, stats_by_game: r.stats_by_game ?? {} })),
  updateMe: (display_name: string) =>
    request<{ user: User }>('/api/me', { method: 'PATCH', body: JSON.stringify({ display_name }) }),
  myGames: (limit = 20, offset = 0, gameId?: GameId) =>
    request<GamesPage>(`/api/me/games?limit=${limit}&offset=${offset}${gameId ? `&game_id=${encodeURIComponent(gameId)}` : ''}`).then((p) => ({
      ...p,
      items: p.items.map(withGame),
    })),
  game: (id: string) => request<GameDetail>(`/api/games/${encodeURIComponent(id)}`).then(withGame),
  catalog: () => request<CatalogGame[]>('/api/catalog'),

  memes: () => request<Meme[]>('/api/memes'),
  myRooms: () => request<ActiveRoom[]>('/api/me/rooms').then((rs) => rs.map(withGame)),
  async memeImage(url: string): Promise<Blob> {
    const token = authToken()
    let res: Response
    try {
      res = await fetch(API_BASE + url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    } catch {
      throw new ApiError(0, 'Немає зв’язку з сервером')
    }
    if (res.status === 401) useAuth.getState().expire()
    if (!res.ok) throw new ApiError(res.status, defaultMessage(res.status))
    return res.blob()
  },

  createRoom: (gameId: GameId) => post<SessionResponse>('/api/rooms', { game_id: gameId }),
  joinRoom: (code: string) => post<SessionResponse>(`/api/rooms/${encodeURIComponent(code)}/join`),
  getRoom: (code: string) =>
    request<RoomInfo>(`/api/rooms/${encodeURIComponent(code)}`).then((r) => ({ ...withGame(r), max_players: r.max_players ?? 6 })),
}
