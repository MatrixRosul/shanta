import type { MatchConfig, ModeType } from '../protocol'

export interface DealSpec {
  mode: ModeType
  hand_size: number
}

/** Max cards per hand: X = floor(36 / N). */
export const maxHand = (players: number) => Math.floor(36 / Math.max(2, players))

/**
 * Client-side mirror of backend `deal_schedule` (games/shanta/match.py) — used for the lobby preview.
 * In a running game always prefer the server's `game.schedule`.
 */
export function dealSchedule(config: MatchConfig, players: number): DealSpec[] {
  const x = maxHand(players)
  const out: DealSpec[] = []
  for (const mode of config.modes) {
    if (mode === 'standard') {
      const peak = config.max_deal_repeats === 'per_player' ? players : 1
      const sizes = [...range(1, x), ...Array<number>(peak).fill(x), ...range(1, x).reverse()]
      for (const s of sizes) out.push({ mode, hand_size: s })
    } else {
      for (let i = 0; i < extraDeals(config, players); i++) out.push({ mode, hand_size: x })
    }
  }
  return out
}

/** [a, b) */
function range(a: number, b: number) {
  return Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i)
}

/** K — deals in each extra mode. */
export const extraDeals = (config: Pick<MatchConfig, 'extra_mode_deals'>, players: number) =>
  config.extra_mode_deals === 'per_player' ? Math.max(2, players) : config.extra_mode_deals
