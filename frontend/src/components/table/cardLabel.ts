import type { CardCode } from '../../protocol'

const RANK: Record<string, string> = { J: 'валет', Q: 'дама', K: 'король', A: 'туз' }
const SUIT: Record<string, string> = { H: 'чирв', D: 'бубон', C: 'хрестів', S: 'пік' }

/** Screen-reader name of a card in Ukrainian: «7 пік», «туз чирв», «дама бубон». */
export function cardLabel(code: CardCode): string {
  const suit = code.slice(-1)
  const rank = code.slice(0, -1)
  return `${RANK[rank] ?? rank} ${SUIT[suit] ?? suit}`
}
