import { MOCK_ENABLED } from './config'
import { rest } from './rest'
import { connectSocket } from './socket'
import type { Backend } from './types'

const realBackend: Backend = { ...rest, connect: connectSocket }

let backendPromise: Promise<Backend> | null = null

/** Resolves the backend. In dev with `?mock=1` a local in-browser mock is loaded lazily. */
export function getBackend(): Promise<Backend> {
  if (!backendPromise) {
    backendPromise =
      import.meta.env.DEV && MOCK_ENABLED
        ? import('../mock/backend').then((m) => m.mockBackend)
        : Promise.resolve(realBackend)
  }
  return backendPromise
}

export type { Backend, Connection, ConnectionStatus } from './types'
export { ApiError } from './types'
