import { useEffect, useState, type ReactNode } from 'react'
import { navigate } from '../../lib/router'

/** True once the page (window or any scrolling container) is scrolled past `px`. */
function useScrolled(px = 8) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = (e: Event) => {
      const t = e.target
      const y = t instanceof Element ? t.scrollTop : window.scrollY
      setScrolled(Math.max(y, window.scrollY) > px)
    }
    document.addEventListener('scroll', on, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', on, { capture: true })
  }, [px])
  return scrolled
}

/**
 * Sticky page header (Profile, game detail…): full-bleed, transparent at the top of the page,
 * a subtle glass bar once scrolled. `container` = the page column's width/padding classes so the
 * back button, title and action line up with the content.
 */
export function PageHeader({
  title,
  subtitle,
  back = '/',
  right,
  container,
}: {
  title: ReactNode
  subtitle?: ReactNode
  back?: string
  right?: ReactNode
  container: string
}) {
  const scrolled = useScrolled()
  return (
    <header
      className={`sticky top-0 z-30 w-full border-b transition-[background-color,border-color,backdrop-filter] duration-200 ${
        scrolled ? 'border-line/8 bg-night/55 backdrop-blur-md' : 'border-transparent bg-transparent'
      }`}
    >
      <div className={`mx-auto flex w-full items-center gap-2 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] lg:gap-3 lg:pb-3 lg:pt-4 ${container}`}>
        <button
          onClick={() => navigate(back)}
          aria-label="Назад"
          className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg-muted transition hover:bg-haze/8 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 5-7 7 7 7" />
          </svg>
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-lg font-extrabold leading-tight text-fg lg:text-[20px]">{title}</h1>
          {subtitle && <div className="truncate text-xs text-fg-muted lg:text-[13px]">{subtitle}</div>}
        </div>
        {right}
      </div>
    </header>
  )
}
