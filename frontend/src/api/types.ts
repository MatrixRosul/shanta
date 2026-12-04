import type {
  AuthResponse,
  CatalogGame,
  GameId,
  ClientMessage,
  GameDetail,
  GamesPage,
  Meme,
  ActiveRoom,
  MeResponse,
  RoomInfo,
  ServerMessage,
  SessionResponse,
  User,
} from '../protocol'

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed'

export interface ConnectionHandlers {
  onMessage: (msg: ServerMessage) => void
  onStatus: (status: ConnectionStatus) => void
  /** Server rejected the session for good (bad token / removed from room). */
  onFatal: (reason: 'invalid_session' | 'removed') => void
}

export interface Connection {
  send: (msg: ClientMessage) => boolean
  close: () => void
}

export interface Backend {
  register(username: string, password: string): Promise<AuthResponse>
  login(username: string, password: string): Promise<AuthResponse>
  logout(): Promise<{ ok: boolean }>
  me(): Promise<MeResponse>
  updateMe(display_name: string): Promise<{ user: User }>
  /** `gameId` → only that game's matches (v3). */
  myGames(limit?: number, offset?: number, gameId?: GameId): Promise<GamesPage>
  game(id: string): Promise<GameDetail>
  memes(): Promise<Meme[]>
  myRooms(): Promise<ActiveRoom[]>
  /** Image bytes of a meme (`url` from `memes()`), fetched with auth. */
  memeImage(url: string): Promise<Blob>
  /** v3: every game the server knows (no auth needed). */
  catalog(): Promise<CatalogGame[]>
  /** Player name = the account's display_name (v2); the room plays `gameId` (v3). */
  createRoom(gameId: GameId): Promise<SessionResponse>
  joinRoom(code: string): Promise<SessionResponse>
  getRoom(code: string): Promise<RoomInfo>
  connect(code: string, token: string, handlers: ConnectionHandlers): Connection
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
