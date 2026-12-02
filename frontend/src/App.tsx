import { MotionConfig } from 'motion/react'
import { matchRoute, usePath } from './lib/router'
import { Home } from './screens/Home'
import { RoomScreen } from './screens/RoomScreen'
import { Toasts } from './components/ui/Toasts'
import { ConnectionBanner } from './components/ui/ConnectionBanner'
import { lazy, Suspense } from 'react'
import { MOCK_ENABLED } from './api/config'

// Dev-only sticker gallery: `?mock=1&scene=stickers`.
const StickerGallery =
  import.meta.env.DEV && MOCK_ENABLED && new URLSearchParams(location.search).get('scene') === 'stickers'
    ? lazy(() => import('./components/stickers/Gallery'))
    : null

export function App() {
  const path = usePath()
  const route = matchRoute(path)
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
      {route.name === 'room' ? <RoomScreen key={route.code} code={route.code} /> : <Home />}
      <ConnectionBanner />
      <Toasts />
    </MotionConfig>
  )
}
