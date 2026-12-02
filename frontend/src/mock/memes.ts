// DEV-ONLY placeholder memes (generated SVG, no photos) so the Меми tab works without the server.
import { ApiError } from '../api/types'
import type { Meme } from '../protocol'
import { currentUser } from './accounts'

const PLACEHOLDERS: { id: string; caption: string; bg: [string, string]; face: string }[] = [
  { id: 'mock-seven', caption: 'Коли тобі прийшла 7♠', bg: ['#ffc477', '#e9a24e'], face: 'happy' },
  { id: 'mock-zero', caption: 'Я ж замовляв нуль…', bg: ['#b6b3f0', '#8c88d8'], face: 'sad' },
  { id: 'mock-deal', caption: 'Хто взагалі роздавав?!', bg: ['#f2a3b3', '#d97f92'], face: 'wow' },
]

function svg(p: (typeof PLACEHOLDERS)[number]): string {
  const mouth =
    p.face === 'happy'
      ? '<path d="M150 230 Q192 270 234 230" stroke="#25264a" stroke-width="12" fill="none" stroke-linecap="round"/>'
      : p.face === 'sad'
        ? '<path d="M150 252 Q192 216 234 252" stroke="#25264a" stroke-width="12" fill="none" stroke-linecap="round"/>'
        : '<ellipse cx="192" cy="244" rx="20" ry="28" fill="#25264a"/>'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="0 0 384 384">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></linearGradient></defs>
  <rect x="10" y="10" width="364" height="364" rx="44" fill="#fffaf2"/>
  <rect x="28" y="28" width="328" height="328" rx="30" fill="url(#g)"/>
  <circle cx="192" cy="196" r="104" fill="#fffaf2" opacity=".9"/>
  <circle cx="156" cy="176" r="13" fill="#25264a"/><circle cx="228" cy="176" r="13" fill="#25264a"/>
  <ellipse cx="128" cy="222" rx="18" ry="10" fill="#f2a3b3"/><ellipse cx="256" cy="222" rx="18" ry="10" fill="#f2a3b3"/>
  ${mouth}
  <text x="192" y="338" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="700" fill="#25264a" opacity=".55">MOCK</text>
</svg>`
}

export const mockMemeIds = PLACEHOLDERS.map((p) => p.id)

export const mockMemes = {
  async memes(): Promise<Meme[]> {
    await new Promise((r) => setTimeout(r, 150))
    currentUser()
    return PLACEHOLDERS.map((p) => ({ id: p.id, caption: p.caption, url: `/api/memes/${p.id}.webp` }))
  },
  async memeImage(url: string): Promise<Blob> {
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 500))
    currentUser()
    const p = PLACEHOLDERS.find((x) => url.includes(x.id))
    if (!p) throw new ApiError(404, 'Мем не знайдено')
    return new Blob([svg(p)], { type: 'image/svg+xml' })
  },
}
