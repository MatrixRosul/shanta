import type {
  AuthResponse,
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
  myGames(limit?: number, offset?: number): Promise<GamesPage>
  game(id: string): Promise<GameDetail>
  memes(): Promise<Meme[]>
  myRooms(): Promise<ActiveRoom[]>
  /** Image bytes of a meme (`url` from `memes()`), fetched with auth. */
  memeImage(url: string): Promise<Blob>
  /** Player name = the account's display_name (v2). */
  createRoom(): Promise<SessionResponse>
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
