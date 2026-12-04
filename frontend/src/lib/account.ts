import { ApiError, getBackend } from '../api'
import type { GameId } from '../protocol'
import { getGameClient } from '../games/registry'
import { useAuth } from '../store/auth'
import { useGame } from '../store/game'
import { navigate } from './router'
import { saveSession } from './session'

const name = () => useAuth.getState().user?.display_name ?? ''

/** Create a room of `gameId` as the logged-in user and open it. Returns false on failure (a toast is shown). */
export async function createAndOpenRoom(gameId: GameId): Promise<boolean> {
  try {
    // Load the game's lobby settings while the server creates the room, so the lobby opens complete.
    const game = getGameClient(gameId)
    const [r] = await Promise.all([
      getBackend().then((b) => b.createRoom(gameId)),
      game?.LobbySettings.preload().catch(() => {}),
    ])
    saveSession(r.code, { player_id: r.player_id, token: r.token, name: name() })
    navigate(`/r/${r.code}`)
    return true
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 401)) useGame.getState().toast(err instanceof ApiError ? err.message : 'Не вдалося створити кімнату')
    return false
  }
}

export async function logout() {
  try {
    await (await getBackend()).logout()
  } catch {
    /* the token is dropped locally anyway */
  }
  useAuth.getState().clear()
  navigate('/login', true)
}
