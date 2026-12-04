import { MotionConfig } from 'motion/react'
import { lazy, Suspense, useEffect } from 'react'
import { matchRoute, navigate, usePath } from './lib/router'
import { Home } from './screens/Home'
// Eager (tiny): the catalog tile morphs into this page via shared layoutIds, which needs both in the same commit.
import { GamePage } from './screens/GamePage'
import { PLATFORM_NAME } from './lib/brand'
import { Toasts } from './components/ui/Toasts'
import { ConnectionBanner } from './components/ui/ConnectionBanner'
import { MOCK_ENABLED } from './api/config'
import { getBackend } from './api'
import { rememberNext, useAuth } from './store/auth'
import { useMemes } from './store/memes'

// Code-split screens: Home stays in the entry chunk; the rest load on demand.
const loadRoom = () => import('./screens/RoomScreen')
const RoomScreen = lazy(() => loadRoom().then((m) => ({ default: m.RoomScreen })))
const LoginScreen = lazy(() => import('./screens/Login').then((m) => ({ default: m.LoginScreen })))
const ProfileScreen = lazy(() => import('./screens/Profile').then((m) => ({ default: m.ProfileScreen })))
const GameDetailScreen = lazy(() => import('./screens/GameDetail').then((m) => ({ default: m.GameDetailScreen })))

/** Light placeholder while a screen chunk loads (usually a few ms from cache). */
function ScreenFallback() {
  return (
    <div className="grid h-dvh-safe place-items-center" aria-busy="true" aria-label="Завантаження">
      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" />
    </div>
  )
}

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

  // Platform pages carry the platform name; a game page / room sets its own title.
  useEffect(() => {
    if (route.name !== 'room' && route.name !== 'play') document.title = PLATFORM_NAME
  }, [route.name])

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

  // The table is the core of the app: warm its chunk once the first screen is up.
  useEffect(() => {
    if (!token) return
    const ric = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500))
    ric(() => void loadRoom())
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
      <Suspense fallback={<ScreenFallback />}>
        {!token || route.name === 'login' ? (
          <LoginScreen />
        ) : !user ? null : route.name === 'room' ? (
          <RoomScreen key={route.code} code={route.code} />
        ) : route.name === 'profile' ? (
          <ProfileScreen />
        ) : route.name === 'game' ? (
          <GameDetailScreen key={route.id} id={route.id} />
        ) : route.name === 'play' ? (
          <GamePage key={route.gameId} gameId={route.gameId} />
        ) : (
          <Home />
        )}
      </Suspense>
      <ConnectionBanner />
      <Toasts />
    </MotionConfig>
  )
}
