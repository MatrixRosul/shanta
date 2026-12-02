import { MotionConfig } from 'motion/react'
import { matchRoute, usePath } from './lib/router'
import { Home } from './screens/Home'
import { RoomScreen } from './screens/RoomScreen'
import { Toasts } from './components/ui/Toasts'
import { ConnectionBanner } from './components/ui/ConnectionBanner'
import { lazy, Suspense, useEffect } from 'react'
import { MOCK_ENABLED } from './api/config'
import { getBackend } from './api'
import { rememberNext, useAuth } from './store/auth'
import { useMemes } from './store/memes'
import { navigate } from './lib/router'
import { LoginScreen } from './screens/Login'
import { ProfileScreen } from './screens/Profile'
import { GameDetailScreen } from './screens/GameDetail'

// Dev-only sticker gallery: `?mock=1&scene=stickers`.
const StickerGallery =
  import.meta.env.DEV && MOCK_ENABLED && new URLSearchParams(location.search).get('scene') === 'stickers'
    ? lazy(() => import('./components/stickers/Gallery'))
    : null

export function App() {
  const path = usePath()
  const route = matchRoute(path)
  const token = useAuth((s) => s.token)
  const user = useAuth((s) => s.user)
  const needLogin = !token && route.name !== 'login'

  // Not logged in → login, remembering where we were going (e.g. an invite link /r/CODE).
  useEffect(() => {
    if (needLogin) {
      rememberNext(path)
      navigate('/login', true)
    } else if (token && route.name === 'login') navigate('/', true)
  }, [needLogin, token, route.name, path])

  // Refresh the profile (and validate the token: a 401 sends us to login).
  useEffect(() => {
    if (!token) return
    let alive = true
    getBackend()
      .then((b) => b.me())
      .then((r) => {
        if (!alive) return
        useAuth.getState().setUser(r.user)
        void useMemes.getState().load() // private meme reactions, once per session
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [token])
  if (StickerGallery)
    return (
      <MotionConfig reducedMotion="user">
        <Suspense>
          <StickerGallery />
        </Suspense>
      </MotionConfig>
    )
  return (
    <MotionConfig reducedMotion="user">
      {!token || route.name === 'login' ? (
        <LoginScreen />
      ) : !user ? null : route.name === 'room' ? (
        <RoomScreen key={route.code} code={route.code} />
      ) : route.name === 'profile' ? (
        <ProfileScreen />
      ) : route.name === 'game' ? (
        <GameDetailScreen key={route.id} id={route.id} />
      ) : (
        <Home />
      )}
      <ConnectionBanner />
      <Toasts />
    </MotionConfig>
  )
}
