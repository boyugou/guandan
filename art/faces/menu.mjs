// The two cards of the title and the seven cards of the menu: a word, and a small picture of it.
import { INK, PAPER as P, RED, clip, egg, fill, fracture, line, pip, put, text, word, down, WORDS as OTHER } from './parts.mjs'

const dot = (x, y, s, c, a = 0) => fill(egg(x, y, s, a), c)

/** 掼 takes the blow, 蛋 keeps an egg in its belly. */
export function title(i) {
  if (OTHER) return latin(i)
  if (!i) return text('smiley', '掼', 34, 74, 316, 408, INK, 24) + fill(fracture(200, 278, 250, 0.55), P)
  const e = egg(188, 341, 49, 0.14, 0.8)
  return text('smiley', '蛋', 34, 74, 316, 408, RED, 24) + fill('M98 310H284L278 372H92Z', RED) + fill(e, P) + clip(e, fill(fracture(188, 341, 49), RED))
}

/** The same in letters, tall as on an old poster: the blow goes through the first word, and the A sits on the egg. */
function latin(i) {
  const g = OTHER.title[i]
  if (!i) return word(g, 36, 82, 314, 392, INK, 22) + fill(fracture(196, 278, 250, 0.55), P)
  const e = egg(184, 404, 74, 0.12, 0.8)
  return word(g, 36, 82, 314, 392, RED, 22) + fill(e, P) + line(e, P, 22) + fill(e, RED) + fill(fracture(184, 404, 74, 1.1), P)
}

// Pictures stand around 0 0, about 190 wide.
const PICTURES = [
  // a shell opens and the four suits come out
  () => {
    const s = 92, e = egg(0, 0, s)
    const teeth = 'L-46 -8L-24 22L2 -10L26 20L48 -12L90 8'
    return put(clip(`M-90 8${teeth}V110H-90Z`, fill(e, RED)), 0, 60)
      + put(clip(`M-90 8${teeth}V-110H-90Z`, fill(e, RED)), 26, -112, 1, 24)
      + pip(0, -56, -22, 27, INK, -24) + pip(1, -18, -48, 27, RED, -8) + pip(2, 26, -44, 27, INK, 8) + pip(3, 60, -16, 27, RED, 24)
  },
  // he is still running
  () => {
    const e = egg(0, 0, 78)
    return line('M-18 64Q-44 92 -78 78M20 66Q50 78 40 124', INK, 13) + line('M-92 92L-78 76M38 126H62', INK, 13)
      + line('M-50 10Q-82 20 -84 -10M48 14Q84 14 86 -16', INK, 11)
      + put(fill(e, P) + clip(e, fill('M-80 22H80V90H-80Z', RED)) + [-4, 38].map(x => line(`M${x - 15} -14Q${x} -32 ${x + 15} -14Q${x} 2 ${x - 15} -14Z`, INK, 4.5) + dot(x + 7, -15, 7.5, INK)).join('') + line('M18 -16L24 4Q24 9 15 8', INK, 4.5) + line(e, INK), 0, 0, 1, 14)
      + line('M-96 -50H-58M-106 -26H-76', INK, 6)
  },
  // a house of one egg, the door stands open
  () => {
    const e = egg(0, 0, 118)
    return fill(e, INK) + fill('M-34 117V20Q-34 -14 0 -14Q34 -14 34 20V117Z', P) + fill('M34 117V14L78 32V134Z', RED) + dot(66, 82, 5, P)
      + dot(0, 84, 27, RED) + dot(0, -58, 15, P) + line('M-96 119H100', INK, 7)
  },
  // partners sit opposite each other
  () => `<circle r="56" fill="${INK}"/>` + [0, 1, 2, 3].map(i => put(dot(0, -88, 27, i % 2 ? INK : RED) + `<rect x="-11" y="-48" width="22" height="30" rx="3" fill="${P}"/>`, 0, 0, 1, i * 90)).join('')
    + dot(0, 0, 13, RED),
  // three sliders
  () => [[-58, 46], [0, -44], [58, 8]].map(([x, y], i) => line(`M${x} -110V110`, INK, 8) + fill(egg(x, y, 32), P) + fill(egg(x, y, 26), i === 1 ? RED : INK)).join(''),
  // the key
  () => put(line('M0 20V128', RED, 15) + fill('M0 84H40V100H24V112H40V128H0Z', RED) + fill(egg(0, -46, 74), RED) + fill(egg(0, -50, 30), P), 0, 0, 1, 20),
  // what was played runs back round the egg
  () => {
    const e = egg(0, 6, 50)
    return line('M-58 -62A88 88 0 1 1 -86 22', INK, 15) + fill('M-98 -74L-34 -92L-44 -28Z', INK)
      + fill(e, RED) + clip(e, fill(fracture(0, 6, 50, 1.3), P))
  },
]
const WORDS = ['人机对战', '继续牌局', '好友对战', '座位规矩', '设置', '进房间', '练牌']
const PLACE = [[268, 392, 0.98], [272, 404, 1.02], [272, 396, 0.86], [268, 414, 0.84], [272, 406, 1], [268, 404, 1], [266, 400, 1.02]]

export function menu(i) {
  const w = [...WORDS[i]], gap = 13
  const size = w.length > 3 ? 120 : 138
  const s = OTHER ? down(OTHER.menu[i], 24, 28, 92, 500, i ? INK : RED, 16) : w.map((ch, k) => text('smiley', ch, 24, 24 + k * (size + gap), w.length > 3 ? 122 : 134, size, i ? INK : RED, 20)).join('')
  const [x, y, k] = PLACE[i]
  return s + put(PICTURES[i](), x, y, k)
}
