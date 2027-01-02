// What all faces share: the inks, the egg, the four suits, the corner index, the pips.
import { readFileSync } from 'node:fs'

export const W = 384, H = 556
export const INK = '#1d1a17', RED = '#c8321f', PAPER = '#f8f3e6', YOLK = '#eba62b'
const GLYPHS = JSON.parse(readFileSync(new URL('./glyphs.json', import.meta.url), 'utf8'))

export const n2 = v => +v.toFixed(2)
export const fill = (d, c, more = '') => `<path fill="${c}" d="${d}" ${more}/>`
export const line = (d, c, w = 6, more = '') =>
  `<path fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}" ${more}/>`
export const put = (s, x, y, k = 1, turn = 0, ky = k) =>
  `<g transform="translate(${n2(x)} ${n2(y)})${turn ? ` rotate(${n2(turn)})` : ''}${k !== 1 || ky !== 1 ? ` scale(${+k.toFixed(4)} ${+ky.toFixed(4)})` : ''}">${s}</g>`
/** s and its mirror image about the upright through x. */
export const both = (s, x) => s + `<g transform="translate(${2 * x} 0) scale(-1 1)">${s}</g>`
let clips = 0
export const clip = (d, s) => { const id = `c${++clips}`; return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${s}</g>` }

/** The egg of the card back: half length s, its point turned by a from straight up. */
export function egg(x, y, s, a = 0, w = 0.76) {
  const at = (px, py) => `${n2(x + s * (px * Math.cos(a) - py * Math.sin(a)))} ${n2(y + s * (px * Math.sin(a) + py * Math.cos(a)))}`
  return `M${at(0, -1)}C${at(w * 0.62, -1)} ${at(w, -0.3)} ${at(w, 0.24)}C${at(w, 0.7)} ${at(w * 0.58, 1)} ${at(0, 1)}`
    + `C${at(-w * 0.58, 1)} ${at(-w, 0.7)} ${at(-w, 0.24)}C${at(-w, -0.3)} ${at(-w * 0.62, -1)} ${at(0, -1)}Z`
}

/** The fracture of the card back, for an egg at x, y of half length s. */
export function fracture(x, y, s, wide = 1) {
  const spine = [[0.5, -0.93, 0], [0.2, -0.5, 0.03], [0.36, -0.3, 0.045], [-0.1, 0.02, 0.06], [0.1, 0.2, 0.05], [-0.34, 0.58, 0.035], [-0.3, 0.72, 0.03], [-0.52, 0.98, 0]]
  const side = k => spine.map(([px, py, w]) => `${n2(x + s * (px + k * w * wide))} ${n2(y + s * (py + k * w * wide * 0.6))}`)
  return `M${side(1).join('L')}L${side(-1).reverse().join('L')}Z`
}

// The suits, each in a box of half height 1. The lobes are the blunt ends of eggs.
const T = Math.PI
export const SUITS = [
  'M0 -1C0.2 -0.62 0.92 -0.22 0.92 0.28C0.92 0.6 0.7 0.78 0.47 0.78C0.3 0.78 0.16 0.7 0.08 0.56C0.1 0.76 0.18 0.9 0.34 1L-0.34 1C-0.18 0.9 -0.1 0.76 -0.08 0.56C-0.16 0.7 -0.3 0.78 -0.47 0.78C-0.7 0.78 -0.92 0.6 -0.92 0.28C-0.92 -0.22 -0.2 -0.62 0 -1Z',
  'M0 0.96C-0.2 0.56 -0.98 0.16 -0.98 -0.38C-0.98 -0.72 -0.76 -0.92 -0.5 -0.92C-0.26 -0.92 -0.07 -0.76 0 -0.5C0.07 -0.76 0.26 -0.92 0.5 -0.92C0.76 -0.92 0.98 -0.72 0.98 -0.38C0.98 0.16 0.2 0.56 0 0.96Z',
  egg(0, -0.5, 0.5, T, 0.82) + egg(-0.49, 0.2, 0.5, T * 0.36, 0.82) + egg(0.49, 0.2, 0.5, -T * 0.36, 0.82)
    + 'M-0.1 -0.1L0.1 -0.1C0.08 0.5 0.14 0.84 0.34 1L-0.34 1C-0.14 0.84 -0.08 0.5 -0.1 -0.1Z',
  'M0 -1C0.17 -0.62 0.46 -0.25 0.78 0C0.46 0.25 0.17 0.62 0 1C-0.17 0.62 -0.46 0.25 -0.78 0C-0.46 -0.25 -0.17 -0.62 0 -1Z',
]
export const pip = (suit, x, y, s, c, turn = 0) => put(fill(SUITS[suit], c), x, y, s, turn)

// ------------------------------------------------ type
/** One character, fitted into a box whose upper left corner is x, y. */
export function text(font, ch, x, y, w, h, c, bold = 0) {
  const g = GLYPHS[font][ch]
  const kx = w / g.w, ky = h / g.h
  const more = bold ? ` stroke="${c}" stroke-width="${bold}" stroke-linejoin="round"` : ''
  return put(`<path fill="${c}"${more} d="${g.d}"/>`, x, y, kx, 0, ky)
}

// Words of another language, as words.py has drawn them. Without one the cards speak Chinese.
const at = process.argv.indexOf('--lang')
export const LANG = at > 0 ? process.argv[at + 1] : ''
export const WORDS = LANG ? JSON.parse(readFileSync(new URL('./words.json', import.meta.url), 'utf8'))[LANG] : null
/** A word fitted into a box, like text(). */
export const word = (g, x, y, w, h, c, bold = 0) =>
  put(`<path fill="${c}"${bold ? ` stroke="${c}" stroke-width="${bold}" stroke-linejoin="round"` : ''} d="${g.d}"/>`, x, y, w / g.w, 0, h / g.h)
/** A word that runs down the left edge: x is its left side there, `high` how high its capitals are (a J hangs lower), `most` how long it may get. */
export const down = (g, x, y, high, most, c, bold = 0) =>
  `<g transform="translate(${x + g.h * high / 808} ${y}) rotate(90)">${word(g, 0, 0, Math.min(most, g.w * high / 808), g.h * high / 808, c, bold)}</g>`

const TALL = 104, MID = 43, TOP = 17
function rankSign(rank, c) {
  const name = '23456789'[rank] ?? 'XJQKA'[rank - 8]
  if (name === 'X')
    // ten: one narrow figure, as black as the others
    return fill(`M31 ${TOP}V${TOP + TALL}H16.5V${TOP + 22}L9.5 ${TOP + 26}V${TOP + 13}L19.5 ${TOP}Z`, c)
      + `<rect x="43" y="${TOP + 7}" width="25" height="${TALL - 14}" rx="12.5" ry="14" fill="none" stroke="${c}" stroke-width="14"/>`
  if (name === 'Q') {
    return text('index', '0', MID - 28, TOP - 1, 56, TALL + 2, c)
      + `<path d="M${MID + 2} ${TOP + 68}L${MID + 26} ${TOP + 110}" stroke="${c}" stroke-width="15"/>`
  }
  const g = GLYPHS.index[name]
  const w = Math.min(61, g.w * TALL / g.h)
  return text('index', name, MID - w / 2, TOP, w, TALL, c)
}

/** Rank over suit, upper left, and again turned by half. */
export function index(rank, suit, c, badge = '') {
  const sign = rankSign(rank, c)
  // The suit is as wide as the strip that is seen of a card in a fan (76). The next row can cover everything
  // below it (y = 198), including a wild badge.
  const s = badge
    ? put(sign, MID * 0.1, 1, 0.9, 0, 0.7) + pip(suit, MID, 112, 19, c) + badge
    : sign + pip(suit, MID, 162, suit === 3 ? 39 : suit === 1 ? 34 : 36, c)
  return s + `<g transform="rotate(180 ${W / 2} ${H / 2})">${s}</g>`
}

// ------------------------------------------------ 2 to 10
// Rows of a tray of eggs, upper half upright, lower half turned. Never more than two
// across: in the hand only the corner shows, and the strip under it stays white.
// rows, size, step down, step across
const TRAY = {
  2: [[1, 1], 92, 222], 3: [[1, 1, 1], 72, 176], 4: [[1, 2, 1], 58, 168, 122], 5: [[2, 1, 2], 50, 180, 108], 6: [[2, 2, 2], 50, 180, 108],
  7: [[1, 2, 1, 2, 1], 44, 103, 110], 8: [[2, 1, 2, 1, 2], 44, 103, 110], 9: [[2, 2, 1, 2, 2], 43, 103, 106], 10: [[2, 2, 2, 2, 2], 43, 103, 106],
}
const LEAN = 0.08 // the tray leans out of the way of the corners
export function number(n, suit, c) {
  const [rows, s, step, across = 0] = TRAY[n]
  return rows.map((k, r) => {
    const dy = (r - (rows.length - 1) / 2) * step
    return Array.from({ length: k }, (_, i) => {
      const dx = (i - (k - 1) / 2) * across - dy * LEAN
      const turn = dy > 1 || (Math.abs(dy) < 1 && i > 0) ? 180 : 0
      return pip(suit, W / 2 + dx, H / 2 + dy, s, c, turn)
    }).join('')
  }).join('')
}

// ------------------------------------------------ aces
/** Is the point inside the closed outline d (M, L, C, Z, V, H not used)? */
export function outline(d, k = 1, ox = 0, oy = 0) {
  const loops = []
  let p
  for (const [, op, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const v = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number)
    if (op === 'M') { loops.push([]); p = [v[0], v[1]]; loops.at(-1).push(p) }
    else if (op === 'L') { p = [v[0], v[1]]; loops.at(-1).push(p) }
    else if (op === 'C') for (let i = 0; i < v.length; i += 6) {
      const [a, b, e, g, x, y] = v.slice(i, i + 6), q = p
      for (let j = 1; j <= 16; j++) {
        const t = j / 16, u = 1 - t
        loops.at(-1).push([u ** 3 * q[0] + 3 * u * u * t * a + 3 * u * t * t * e + t ** 3 * x, u ** 3 * q[1] + 3 * u * u * t * b + 3 * u * t * t * g + t ** 3 * y])
      }
      p = [x, y]
    }
  }
  return loops.map(l => l.map(([x, y]) => [ox + k * x, oy + k * y]))
}
/** Distance from a point to the edge of the union of loops, negative outside. */
export function depth(loops, x, y) {
  let inside = false, best = 1e9
  for (const l of loops) {
    let odd = false, near = 1e9
    for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
      const [ax, ay] = l[i], [bx, by] = l[j]
      if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
      near = Math.min(near, Math.hypot(x - ax - t * dx, y - ay - t * dy))
    }
    if (odd) { best = inside ? Math.max(best, near) : near; inside = true }
    else if (!inside) best = Math.min(best, near)
  }
  return inside ? best : -best
}

/** The blow of the card back, running through an outline from the point x, y. */
export function blast(loops, x, y, { first = 56, grow = 1.175, count = 20, stretch = 1.18, max = 13, rings = 12, rim = 9, soft = 40 } = {}) {
  const spots = []
  for (let ring = 0, r = first; ring < rings; r *= grow, ring++)
    for (let i = 0; i < count; i++) {
      const t = ((i + (ring % 2) / 2) / count) * 2 * Math.PI + Math.PI / 2
      spots.push([x + r * Math.cos(t), y + r * Math.sin(t) * stretch])
    }
  let d = ''
  for (const [px, py] of spots) {
    const gap = Math.min(...spots.map(([a, b]) => Math.hypot(a - px, b - py) || 999))
    const edge = depth(loops, px, py)
    const size = Math.min(gap * 0.5, max) * Math.min(1, 0.3 + edge / soft)
    if (edge < size + rim - 3 || size < 2) continue
    d += egg(px, py, size, Math.atan2(py - y, px - x) + Math.PI / 2)
  }
  return d
}

export function ace(suit, c) {
  const k = [140, 132, 140, 162][suit], x = W / 2, y = [272, 290, 272, H / 2][suit]
  const d = SUITS[suit], loops = outline(d, k, x, y)
  const ey = [311, 264, 268, H / 2][suit]
  const s = [42, 43, 36, 41][suit]
  return pip(suit, x, y, k, c) + fill(blast(loops, x, ey, { first: s * 1.32 }), PAPER) + fill(egg(x, ey, s), PAPER) + fill(fracture(x, ey, s), c)
}
