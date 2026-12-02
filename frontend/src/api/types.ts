import type { ClientMessage, RoomInfo, ServerMessage, SessionResponse } from '../protocol'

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
  createRoom(name: string): Promise<SessionResponse>
  joinRoom(code: string, name: string): Promise<SessionResponse>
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
