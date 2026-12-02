import { motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { getBackend, ApiError } from '../api'
import { navigate } from '../lib/router'
import { listSessions, loadName, saveName, saveSession } from '../lib/session'
import { useGame } from '../store/game'
import { Button } from '../components/ui/Button'
import { Logo } from '../components/ui/Logo'
import { PlayingCard } from '../components/cards/PlayingCard'
import { MOCK_ENABLED } from '../api/config'

const HERO = ['AH', 'KD', '7S', 'QC', '10H']

export function HeroFan({ w = 70 }: { w?: number }) {
  return (
    <div className="relative mx-auto" style={{ width: w * 3.4, height: w * 1.75 }}>
      {HERO.map((c, i) => {
        const k = i - 2
        return (
          <motion.div
            key={c}
            className="absolute left-1/2 top-2"
            style={{ marginLeft: -w / 2, transformOrigin: '50% 160%', zIndex: c === '7S' ? 10 : i }}
            initial={{ rotate: 0, y: 30, opacity: 0 }}
            animate={{ rotate: k * 13, y: Math.abs(k) * 5 + (c === '7S' ? -8 : 0), opacity: 1 }}
            transition={{ delay: 0.15 + i * 0.07, type: 'spring', stiffness: 160, damping: 18 }}
          >
            <PlayingCard card={c} w={w} shadow="lg" />
          </motion.div>
        )
      })}
    </div>
  )
}

export function NameField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-[0.16em] text-accent-hi/70">Твоє ім’я</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, 20))}
        autoFocus={autoFocus}
        autoComplete="nickname"
        enterKeyHint="go"
        placeholder="Наприклад, Остап"
        className="h-13 w-full rounded-2xl border border-line/15 bg-night/30 px-4 text-[17px] text-fg placeholder:text-fg/25 outline-none transition focus:border-accent/50 focus:bg-night/35"
      />
    </label>
  )
}

export function Home() {
  const [name, setName] = useState(loadName)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<null | 'create' | 'join'>(null)
  const [recent] = useState(() => listSessions().filter((r) => MOCK_ENABLED || !r.code.startsWith('DEMO')).slice(0, 3))
  const toast = useGame((s) => s.toast)
  const trimmed = name.trim()

  async function create(e?: FormEvent) {
    e?.preventDefault()
    if (!trimmed) return toast('Введи ім’я', 'info')
    setBusy('create')
    try {
      saveName(trimmed)
      const be = await getBackend()
      const r = await be.createRoom(trimmed)
      saveSession(r.code, { player_id: r.player_id, token: r.token, name: trimmed })
      navigate(`/r/${r.code}`)
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Не вдалося створити гру')
    } finally {
      setBusy(null)
    }
  }

  async function join(e?: FormEvent) {
    e?.preventDefault()
    const c = code.trim().toUpperCase()
    if (!trimmed) return toast('Введи ім’я', 'info')
    if (c.length < 4) return toast('Введи код кімнати', 'info')
    setBusy('join')
    try {
      saveName(trimmed)
      const be = await getBackend()
      const r = await be.joinRoom(c, trimmed)
      saveSession(r.code, { player_id: r.player_id, token: r.token, name: trimmed })
      navigate(`/r/${r.code}`)
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Не вдалося приєднатися')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col justify-center px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+24px)]">
        <HeroFan />
        <div className="mt-2">
          <Logo size={60} />
          <p className="mt-3 text-center text-[15px] text-fg-muted">Карткова гра на взятки з замовленням</p>
        </div>

        <motion.form
          onSubmit={create}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="glass mt-8 rounded-panel p-5"
        >
          <NameField value={name} onChange={setName} />
          <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy !== null}>
            {busy === 'create' ? 'Створюємо…' : 'Створити гру'}
          </Button>

          <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-[0.2em] text-fg/35">
            <span className="h-px flex-1 bg-accent/15" />
            або за кодом
            <span className="h-px flex-1 bg-accent/15" />
          </div>

          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8))}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void join())}
              placeholder="КОД"
              aria-label="Код кімнати"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="h-13 min-w-0 flex-1 rounded-2xl border border-line/15 bg-night/30 px-4 text-center font-display font-black tabular text-xl tracking-[0.35em] text-accent-hi placeholder:tracking-[0.2em] placeholder:text-fg/20 outline-none transition focus:border-accent/50"
            />
            <Button type="button" size="lg" onClick={() => void join()} disabled={busy !== null} className="!h-13">
              {busy === 'join' ? '…' : 'Увійти'}
            </Button>
          </div>
        </motion.form>
        {recent.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="text-fg/40">Повернутись:</span>
            {recent.map((r) => (
              <button
                key={r.code}
                onClick={() => navigate(`/r/${r.code}`)}
                className="h-11 rounded-full border border-line/20 bg-night/25 px-4 font-display font-black tabular tracking-[0.15em] text-accent-hi transition hover:bg-accent/10"
              >
                {r.code}
              </button>
            ))}
          </div>
        )}
        {MOCK_ENABLED && (
          <p className="mt-4 text-center text-xs text-accent/60">
            Mock-режим: локальна гра без сервера. Сцени: <code>?mock=1&amp;scene=bidding</code>
          </p>
        )}
      </div>
    </div>
  )
}
