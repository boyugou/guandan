// The heart of the level, the card that stands for any other. The only one with a yolk.
import { H, INK, PAPER, RED, SUITS, W, YOLK, blast, egg, fill, index, put, text, WORDS } from './parts.mjs'

const X = W / 2, Y = H / 2, S = 104
// the field inside which the blow runs: the card without its corners
const field = [[[86, 14], [370, 14], [370, 300], [370, 300], [298, 300], [298, 542], [14, 542], [14, 256], [86, 256]]]

/** Instead of a word, where no Chinese is read. */
const STAR = `M${Array.from({ length: 10 }, (_, i) => [43 + (i % 2 ? 9.6 : 23) * Math.sin(i * Math.PI / 5), 163.5 - (i % 2 ? 9.6 : 23) * Math.cos(i * Math.PI / 5)].map(v => v.toFixed(1)).join(' ')).join('L')}Z`
const badge = `<rect x="14" y="135" width="58" height="53" rx="9" fill="${YOLK}"/>`
  + (WORDS ? fill(STAR, INK) : text('smiley', '配', 21, 141, 44, 41, INK, 8))

export const wild = rank => `<rect x="-2" y="-2" width="${W + 4}" height="${H + 4}" fill="${RED}"/>`
  + fill(blast(field, X, Y, { first: S * 1.16, grow: 1.13, count: 26, stretch: 1.14, max: 15, rim: 4, soft: 60 }), PAPER)
  + fill(egg(X, Y, S), PAPER) + put(fill(SUITS[1], YOLK), X, Y + 20, 52)
  + index(rank, 1, PAPER, badge)
