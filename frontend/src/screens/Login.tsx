import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, getBackend } from '../api'
import { navigate } from '../lib/router'
import { takeNext, useAuth } from '../store/auth'
import { Button } from '../components/ui/Button'
import { Logo } from '../components/ui/Logo'
import { HeroFan } from '../components/ui/HeroFan'
import { MOCK_ENABLED } from '../api/config'

type Tab = 'login' | 'register'

const USERNAME = /^[\p{L}\p{N}_.-]+$/u

export function validateUsername(v: string): string | null {
  const s = v.trim()
  if (!s) return 'Введи логін'
  if (s.length < 3) return 'Щонайменше 3 символи'
  if (s.length > 20) return 'Не більше 20 символів'
  if (!USERNAME.test(s)) return 'Лише літери, цифри та _ . -'
  return null
}
export function validatePassword(v: string): string | null {
  if (!v) return 'Введи пароль'
  if (v.length < 6) return 'Щонайменше 6 символів'
  if (v.length > 128) return 'Не більше 128 символів'
  return null
}

function serverMessage(e: unknown, tab: Tab): string {
  if (!(e instanceof ApiError)) return 'Щось пішло не так. Спробуй ще раз'
  if (e.status === 0) return 'Немає зв’язку з сервером'
  if (e.status === 401) return 'Невірний логін або пароль'
  if (e.status === 409) return 'Цей логін уже зайнятий — спробуй інший'
  if (e.status === 429) return 'Забагато спроб. Зачекай хвилинку і спробуй знову'
  if (e.status === 400) return e.message || (tab === 'register' ? 'Перевір логін і пароль' : 'Невірні дані')
  return e.message
}

export function LoginScreen() {
  const signIn = useAuth((s) => s.signIn)
  const [tab, setTab] = useState<Tab>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [touched, setTouched] = useState({ u: false, p: false })
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const invited = /^\/r\//.test(sessionStorage.getItem('shanta:next') ?? '')

  useEffect(() => setError(null), [tab, username, password])

  const uErr = validateUsername(username)
  const pErr = validatePassword(password)
  const showU = (touched.u || submitted) && uErr
  const showP = (touched.p || submitted) && pErr

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (uErr || pErr) return
    setBusy(true)
    setError(null)
    try {
      const be = await getBackend()
      const r = tab === 'login' ? await be.login(username.trim(), password) : await be.register(username.trim(), password)
      signIn(r.auth_token, r.user)
      navigate(takeNext(), true)
    } catch (err) {
      setError(serverMessage(err, tab))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col justify-center px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+20px)] [@media(max-height:500px)_and_(min-width:640px)]:max-w-3xl [@media(max-height:500px)_and_(min-width:640px)]:flex-row [@media(max-height:500px)_and_(min-width:640px)]:items-center [@media(max-height:500px)_and_(min-width:640px)]:gap-10 [@media(max-height:500px)_and_(min-width:640px)]:py-4">
        {/* Short landscape phones: no fan, brand on the left and the form beside it — all on one screen. */}
        <div className="[@media(max-height:500px)_and_(min-width:640px)]:flex-1">
        <div className="[@media(max-height:500px)]:hidden">
          <HeroFan w={58} />
        </div>
        <Logo size={50} />
        <p className="mt-2 text-center text-[15px] text-fg-muted [@media(max-height:500px)]:mt-1 [@media(max-height:500px)]:text-sm">
          {invited ? 'Увійди, щоб приєднатися до гри' : 'Карткова гра на взятки з замовленням'}
        </p>
        </div>

        <motion.form
          onSubmit={submit}
          noValidate
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="glass mt-6 rounded-panel p-5 [@media(max-height:500px)]:mt-4 [@media(max-height:500px)_and_(min-width:640px)]:mt-0 [@media(max-height:500px)_and_(min-width:640px)]:w-[380px] [@media(max-height:500px)_and_(min-width:640px)]:shrink-0 [@media(max-height:500px)_and_(min-width:640px)]:py-4"
        >
          <div role="tablist" className="relative mb-5 [@media(max-height:500px)]:mb-3 grid grid-cols-2 rounded-2xl bg-night/30 p-1">
            {(
              [
                ['login', 'Увійти'],
                ['register', 'Реєстрація'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => {
                  setTab(k)
                  setSubmitted(false)
                  setTouched({ u: false, p: false })
                }}
                className={`relative h-11 rounded-xl text-[15px] font-bold transition-colors ${tab === k ? 'text-accent-fg' : 'text-fg-muted hover:text-fg'}`}
              >
                {tab === k && (
                  <motion.span
                    layoutId="auth-tab"
                    className="absolute inset-0 rounded-xl bg-accent shadow-[0_8px_20px_-10px_var(--color-accent)]"
                    transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                  />
                )}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>

          <Field
            label="Логін"
            error={showU ? uErr : null}
            hint={tab === 'register' ? '3–20 символів: літери, цифри, _ . -' : undefined}
          >
            {(id, describedBy) => (
              <input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={!!showU}
                value={username}
                onChange={(e) => setUsername(e.target.value.slice(0, 40))}
                onBlur={() => setTouched((t) => ({ ...t, u: true }))}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="наприклад, ostap"
                className={inputCls(!!showU)}
              />
            )}
          </Field>

          <Field label="Пароль" error={showP ? pErr : null} hint={tab === 'register' ? 'Від 6 до 128 символів' : undefined}>
            {(id, describedBy) => (
              <div className="relative">
                <input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={!!showP}
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value.slice(0, 200))}
                  onBlur={() => setTouched((t) => ({ ...t, p: true }))}
                  autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                  placeholder={tab === 'login' ? 'Твій пароль' : 'Мінімум 6 символів'}
                  className={`${inputCls(!!showP)} pr-13`}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? 'Сховати пароль' : 'Показати пароль'}
                  aria-pressed={show}
                  className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-xl text-fg-muted transition hover:text-fg"
                >
                  <EyeIcon open={show} />
                </button>
              </div>
            )}
          </Field>

          <AnimatePresence>
            {error && (
              <motion.div
                role="alert"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mb-1 mt-1 rounded-2xl border border-loss/25 bg-loss/10 px-3.5 py-2.5 text-sm text-loss">{error}</div>
              </motion.div>
            )}
          </AnimatePresence>

          <Button type="submit" variant="primary" size="lg" className="mt-2 w-full" disabled={busy}>
            {busy ? (tab === 'login' ? 'Входимо…' : 'Створюємо акаунт…') : tab === 'login' ? 'Увійти' : 'Зареєструватися'}
          </Button>
          <p className="mt-3 text-center text-[13px] text-fg-muted">
            {tab === 'login' ? (
              <>
                Вперше тут?{' '}
                <button type="button" className="font-bold text-accent-hi hover:underline" onClick={() => setTab('register')}>
                  Створи акаунт
                </button>
              </>
            ) : (
              <>
                Вже маєш акаунт?{' '}
                <button type="button" className="font-bold text-accent-hi hover:underline" onClick={() => setTab('login')}>
                  Увійди
                </button>
              </>
            )}
          </p>
        </motion.form>
        {MOCK_ENABLED && <p className="mt-4 text-center text-xs text-accent/60">Mock-режим: акаунти зберігаються лише в цьому браузері</p>}
      </div>
    </div>
  )
}

const inputCls = (bad: boolean) =>
  `h-13 w-full rounded-2xl border bg-night/30 px-4 text-[17px] text-fg placeholder:text-fg/45 outline-none transition focus:bg-night/35 ${
    bad ? 'border-loss/50 focus:border-loss/70' : 'border-line/15 focus:border-accent/50'
  }`

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error: string | null
  hint?: string
  children: (id: string, describedBy: string) => ReactNode
}) {
  const id = useId()
  const msgId = `${id}-msg`
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.16em] text-accent-hi/70">
        {label}
      </label>
      {children(id, msgId)}
      {(error || hint) && (
        <div id={msgId} className={`mt-1 px-1 text-[12.5px] ${error ? 'text-loss' : 'text-fg/60'}`}>
          {error ?? hint}
        </div>
      )}
    </div>
  )
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
      {!open && <path d="M4 20 20 4" />}
    </svg>
  )
}
