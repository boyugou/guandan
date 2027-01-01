// Two acrobats: the small one upside down and up to something, the big one at the top of his act.
import { INK, PAPER as P, RED, clip, egg, fill, line, put, text, both, down, WORDS, fracture } from './parts.mjs'

const dot = (x, y, s, c, a = 0) => fill(egg(x, y, s, a), c)
const rim = (d, m, w = 6) => fill(d, P) + line(d, m, w)

/** The fool's cap: three horns, an egg at the end of each. Stands on y = 0, looks up. */
const cap = (m, a) =>
  fill('M-84 6C-110 -60 -150 -70 -172 -30C-176 -104 -104 -140 -46 -84L-20 0Z', m) + fill('M84 6C110 -60 150 -70 172 -30C176 -104 104 -140 46 -84L20 0Z', m)
  + fill('M-58 4C-54 -70 -40 -130 0 -168C40 -130 54 -70 58 4Z', a)
  + dot(-172, -16, 19, a, Math.PI) + dot(172, -16, 19, a, Math.PI) + dot(0, -176, 21, m)
  + fill('M-88 -4Q0 -44 88 -4L94 24Q0 -18 -94 24Z', m) + [-60, -30, 0, 30, 60].map(x => dot(x, 2 - 16 + x * x * 0.0052, 7.5, P)).join('')

const checks = (m, a, y, rows, x = 0) => {
  let s = ''
  for (let r = 0; r < rows; r++) for (let i = -5; i <= 5; i++) {
    const cx = x + (i + (r % 2) / 2) * 44, cy = y + r * 32
    s += fill(`M${cx} ${cy - 32}L${cx + 22} ${cy}L${cx} ${cy + 32}L${cx - 22} ${cy}Z`, r % 2 ? a : m)
  }
  return s
}

const shoe = (x, y, turn, m, a, k = 1, flip = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${flip * k} ${k})">${fill('M-13 -16L11 -14C13 2 26 8 48 4C64 0 64 -20 50 -20C48 -20 47 -18 47 -16C50 -14 48 -8 42 -8C74 -8 72 20 40 22L-14 20Z', m)}${line('M-14 -17L12 -15', a, 9)}</g>`
const fingers = (x, y, a, turn = 0) => put(rim(egg(0, 0, 17, 0, 0.84), a, 5), x, y, 1, turn)

/** On one toe, on an egg, six others in the air. */
function bigOne(m, a) {
  const e = egg(0, 0, 112)
  const face = both(line('M-52 -6Q-32 -34 -12 -6', a, 7) + dot(-58, 24, 13, m), 0) + line('M2 -2Q-10 20 7 21', a, 6)
    + fill('M-46 34Q0 48 46 34Q38 82 0 82Q-38 82 -46 34Z', a) + fill('M-26 70Q0 50 26 70Q14 80 0 80Q-14 80 -26 70Z', m)
  const juggle = Array.from({ length: 7 }, (_, i) => {
    const t = Math.PI * (1 + (i + 0.5) / 7)
    return dot(220 + 122 * Math.cos(t), 196 + 158 * Math.sin(t), i === 3 ? 27 : 20, i % 2 ? a : m, t + Math.PI / 2)
  }).join('')
  const ground = egg(206, 500, 84, -Math.PI / 2, 0.5)
  return juggle
    + line('M112 318Q82 296 90 234', a, 16) + line('M298 310Q342 290 336 228', a, 16) + fingers(91, 226, a, -8) + fingers(336, 220, a, 8)
    + line('M170 384Q128 430 84 398', a, 18) + shoe(76, 394, 34, m, a, 0.85, -1)
    + line('M222 396Q234 424 224 444', a, 18) + shoe(222, 452, 0, m, a, 0.85)
    + fill(ground, m) + clip(ground, [0, 1, 2, 3].map(i => line(`M${158 + i * 36} 444Q${142 + i * 36} 500 ${158 + i * 36} 554`, P, 5)).join(''))
    + put(fill(e, P) + clip(e, face + checks(m, a, 124, 2)) + line(e, a), 206, 300, 1, 5) + put(cap(m, a), 213, 232, 0.56, 5)
}

/** A mask, a finger on the lips, and an egg that is not his. */
function smallOne(m, a) {
  const e = egg(0, 0, 112)
  const almond = x => { const d = `M${x - 21} 0Q${x} -20 ${x + 21} 0Q${x} 18 ${x - 21} 0Z`; return fill(d, P) + clip(d, dot(x - 9, 0, 11, m)) }
  const face = fill('M-120 -22Q-50 -34 0 -14Q50 -34 120 -22V24Q40 40 8 14Q0 8 -8 14Q-40 40 -120 24Z', m) + almond(-38) + almond(38)
    + line('M-34 48Q8 78 44 40M40 34L50 42', m, 6.5) + dot(66, 46, 12, a)
  return line('M284 330Q334 330 322 286', m, 16)
    + fill(egg(318, 246, 46, 0.16), a) + fill(fracture(318, 246, 46), P)
    + line('M168 388Q120 412 116 462', m, 18) + shoe(114, 470, 22, a, m, 0.85, -1)
    + line('M232 390Q262 424 246 484', m, 18) + shoe(246, 494, 0, a, m, 0.85, -1)
    + put(fill(e, P) + clip(e, face + checks(m, a, 100, 2)) + line(e, m), 200, 298, 1, -7) + put(cap(m, a), 192, 230, 0.56, -9)
    + line('M118 356Q96 420 158 382', m, 16)
    + line('M166 372L172 344', m, 15) + line('M166 372L172 344', P, 6) + fingers(163, 378, m, 20) + fingers(322, 290, m, 10)
}

/** Without the corners. */
export const figure = (big) => (big ? bigOne(RED, INK) : smallOne(INK, RED))
export function joker(big) {
  const c = big ? RED : INK
  const s = WORDS ? down(WORDS.joker, 13, 20, 56, 190, c, 26) : text('smiley', big ? '大' : '小', 13, 18, 60, 78, c, 36) + text('smiley', '王', 13, 106, 60, 74, c, 36)
  return figure(big) + s + `<g transform="rotate(180 192 278)">${s}</g>`
}
