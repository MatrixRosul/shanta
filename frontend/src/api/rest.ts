import type { RoomInfo, SessionResponse } from '../protocol'
import { API_BASE } from './config'
import { ApiError } from './types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(API_BASE + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch {
    throw new ApiError(0, 'Немає зв’язку з сервером')
  }
  if (!res.ok) {
    let detail = ''
    try {
      const body = (await res.json()) as { detail?: unknown; message?: unknown }
      const d = body.detail ?? body.message
      if (typeof d === 'string') detail = d
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, detail || defaultMessage(res.status))
  }
  return (await res.json()) as T
}

function defaultMessage(status: number) {
  if (status === 404) return 'Кімнату не знайдено'
  if (status === 409) return 'Кімната повна або гра вже йде'
  return `Помилка сервера (${status})`
}

export const rest = {
  createRoom: (name: string) =>
    request<SessionResponse>('/api/rooms', { method: 'POST', body: JSON.stringify({ name }) }),
  joinRoom: (code: string, name: string) =>
    request<SessionResponse>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  getRoom: (code: string) => request<RoomInfo>(`/api/rooms/${encodeURIComponent(code)}`),
}
