import type { ReactNode } from 'react'
import { PlayingCard } from '../../../components/cards/PlayingCard'
import type { ModeType } from '../protocol'
import { MODES, ModeIcon } from '../modes'

function H({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 mt-5 font-display text-lg font-extrabold text-fg first:mt-0">{children}</h3>
}

function Row({ a, b }: { a: ReactNode; b: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/5 py-1.5 last:border-0">
      <span className="text-fg-muted">{a}</span>
      <span className="text-right font-semibold text-accent-hi tabular">{b}</span>
    </div>
  )
}

function M({ m }: { m: ModeType }) {
  return (
    // Plain inline text (not inline-flex) so the row's baseline is the label's text baseline.
    <span className="whitespace-nowrap">
      <span className="mr-2 inline-block align-[-4px]" style={{ color: MODES[m].tint }} aria-hidden>
        <ModeIcon mode={m} size={18} />
      </span>
      {MODES[m].label}
    </span>
  )
}

/** Concise rules cheat-sheet (see docs/rules/shanta.md). */
export function RulesContent() {
  return (
    <div className="text-[14px] leading-relaxed text-fg/80">
      <H>Суть</H>
      <p>
        Колода 36 карт (6…Т), 2–6 гравців. Кожен замовляє, скільки взяток візьме, і намагається взяти рівно стільки.
        Перемагає той, у кого найбільше очок після всіх режимів.
      </p>

      <H>Режими</H>
      <Row a={<M m="standard" />} b="1 → X → 1 карта" />
      <Row a={<M m="no_trump" />} b="X карт, без козиря" />
      <Row a={<M m="plus" />} b="без замовлень" />
      <Row a={<M m="minus" />} b="без замовлень" />
      <Row a={<M m="dark" />} b="замовлення наосліп" />
      <p className="mt-1 text-xs text-fg-muted">X = 36 / кількість гравців (2 → 18, 3 → 12, 4 → 9, 5 → 7, 6 → 6).</p>

      <H>Замовлення</H>
      <p>
        По черзі від першого гравця: від 0 до кількості карт. <b className="text-fg">Останній</b> не може назвати
        число, з яким сума замовлень дорівнює кількості карт.
      </p>

      <H>Взятка</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>Ходити в масть обов’язково. Нема масті — клади будь-яку, бити козирем не обов’язково.</li>
        <li>Бере найстарший козир, інакше — найстарша карта масті ходу.</li>
        <li>Переможець взятки ходить першим у наступній.</li>
        <li>Якщо козирем випала 7♠ — у цій роздачі козиря немає (грається як безкозирка).</li>
      </ul>

      <div className="mt-5 flex gap-3 rounded-2xl border border-line/25 bg-accent/[0.06] p-3">
        <div className="shrink-0 pt-1">
          <PlayingCard card="7S" w={46} shadow="sm" />
        </div>
        <div>
          <div className="font-display text-lg font-extrabold text-fg">7♠ — особлива карта</div>
          <p className="text-[13px] text-fg-muted">Можна покласти будь-коли, навіть маючи масть ходу.</p>
          <p className="mt-2 text-[13px]">
            <b className="text-fg">Починаєш взятку</b> — оголоси команду:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px]">
            <li>
              <b className="text-fg">Старший козир</b> — усі кладуть найстарший козир, взятка твоя.
            </li>
            <li>
              <b className="text-fg">Старша [масть]</b> — усі кладуть найстаршу карту масті, взятка твоя.
            </li>
            <li>
              <b className="text-fg">Найнижча [масть]</b> — усі кладуть найнижчу; 7♠ — найнижча карта цієї масті,
              далі за звичайними правилами.
            </li>
          </ul>
          <p className="mt-2 text-[13px]">
            <b className="text-fg">У чужій взятці</b>: <b className="text-fg">Забрати</b> (б’є все) або{' '}
            <b className="text-fg">Злити</b> (найнижча карта масті ходу).
          </p>
        </div>
      </div>

      <H>Очки</H>
      <div className="grid gap-x-6 sm:grid-cols-2">
        <div>
          <div className="mb-1 text-xs uppercase tracking-wider text-fg-muted">Стандарт / Безкозирка</div>
          <Row a="0 і взяв 0" b="+5" />
          <Row a="Взяв рівно b" b="+10 × b" />
          <Row a="Недобір" b="−10 × (b − t)" />
          <Row a="Перебір" b="+t" />
        </div>
        <div>
          <div className="mb-1 mt-3 text-xs uppercase tracking-wider text-fg-muted sm:mt-0">Інші режими</div>
          <Row a={<M m="plus" />} b="+10 за взятку, 0 → −50" />
          <Row a={<M m="minus" />} b="−10 за взятку, 0 → +50" />
          <Row a={<M m="dark" />} b="як Стандарт × множник" />
        </div>
      </div>
    </div>
  )
}
