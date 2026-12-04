// Short rules (docs/rules/govno.md) for the sheet on the game page, in the lobby and at the table.
import { Palm } from './Art'

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: 'Мета',
    items: [
      'Позбутися всіх карт. Хто позбувся — виходить і займає наступне місце.',
      'Грають до останнього: у кого карти лишилися останнім — програв.',
    ],
  },
  {
    title: 'Роздача',
    items: [
      '2–6 гравців, колода 36 карт. Кожному — порівну лицем донизу (зайві не грають).',
      'Свої карти ти не бачиш — лише їх кількість.',
    ],
  },
  {
    title: 'Хід',
    items: [
      'По колу кожен торкається своєї колоди — верхня карта летить відкритою на стопку.',
      'Не встиг за таймер — сервер кидає карту за тебе.',
    ],
  },
  {
    title: 'Збіг',
    items: [
      'Нова карта збіглася з попередньою за мастю або номіналом (В на В, 9 на 9, ♥ на ♥) — всі б’ють по стопці.',
      'Останній, хто поставив руку, забирає всю стопку.',
      'Хибна рука: вдарив без збігу — стопку забираєш ти.',
    ],
  },
  {
    title: 'Забрана стопка',
    items: [
      'Карти йдуть у колоду того, хто забрав, і колода перемішується.',
      'Наступним ходить той, хто забрав стопку.',
    ],
  },
  {
    title: 'Остання карта',
    items: [
      'Кинув останню карту без збігу — виходиш. Зі збігом — теж б’єш: останній забирає стопку й лишається в грі.',
    ],
  },
]

export default function GovnoRules() {
  return (
    <div className="space-y-5 pb-2">
      <div className="flex items-center gap-3 rounded-2xl border border-accent/25 bg-accent/10 px-4 py-3">
        <Palm size={30} color="var(--color-accent)" />
        <p className="text-sm font-semibold leading-snug text-accent-hi lg:text-[15px]">
          Гра на реакцію: збіг — і всі б’ють по стопці.
        </p>
      </div>
      {SECTIONS.map((s) => (
        <section key={s.title}>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-accent-hi/70 lg:text-[13px]">{s.title}</h3>
          <ul className="space-y-1.5">
            {s.items.map((t) => (
              <li key={t} className="flex gap-2 text-[15px] leading-snug text-fg/90 lg:text-base">
                <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent/60" aria-hidden />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-xs leading-snug text-fg-muted lg:text-[13px]">
        Місця: 1 — хто першим позбувся карт, останнє — програвший. Очки = кількість гравців − місце.
      </p>
    </div>
  )
}
