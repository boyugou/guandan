// Twelve eggs of rank: guards, queens, kings. An egg of one size in every card,
// the garment printed solid, the shell left ivory.
import { INK, RED, PAPER as P, SUITS, blast, both, clip, egg, fill, line, n2, outline, pip, put } from './parts.mjs'

const X = 198, Y = 374, S = 150
const BODY = egg(X, Y, S)
const mir = s => both(s, X)
const rect = (x, y, w, h, c, r = 0) => `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" rx="${r}" fill="${c}"/>`
const dot = (x, y, s, c, a = 0) => fill(egg(x, y, s, a), c)
/** The shell itself, its garment clipped to it, the face on top. */
const body = (m, garment, face) => fill(BODY, P) + clip(BODY, face + garment) + line(BODY, m, 6)

/** An almond eye: look −1…1 to the side, lid 0…1 how far it is closed. */
function eye(x, y, c, { look = 0, lid = 0.25, w = 20, up = 0, flip = 1, iris = c } = {}) {
  const top = `M${x - w} ${y}Q${x} ${y - w * 1.05} ${x + w} ${y}`
  const shape = `${top}Q${x} ${y + w * 0.95} ${x - w} ${y}Z`
  const cut = y - w * 0.52 + lid * w
  return fill(shape, P) + clip(shape, dot(x + look * w * 0.42, y - up * 4, w * 0.5, iris) + rect(x - w, y - w, 2 * w, cut - y + w, c))
    + line(`M${x - w} ${y}Q${x} ${y + w * 0.95} ${x + w} ${y}`, c, 3.5) + line(`M${x - w - (flip < 0 ? 7 : 0)} ${y + (flip < 0 ? -2 : 0)}L${x - w} ${y}Q${x} ${y - w * 1.05} ${x + w} ${y}${flip > 0 ? `l7 -2` : ''}`, c, 5.5)
}
const shut = (x, y, c, w = 19, bow = 13) => line(`M${x - w} ${y}Q${x} ${y + bow * 1.6} ${x + w} ${y}`, c, 6)
/** Brow and nose in one stroke. */
const nose = (c, { x = X, y = 318, len = 44, brow = 46, side = -1, w = 5.5 } = {}) =>
  line(`M${x + side * (brow + 16)} ${y - 14}Q${x + side * 34} ${y - 34} ${x + side * 10} ${y - 16}Q${x + side * 4} ${y - 10} ${x + side * 5} ${y}L${x + side * 9} ${y + len - 8}Q${x + side * 10} ${y + len + 2} ${x - side * 6} ${y + len}`, c, w)
const lips = (x, y, c, k = 1) => put(fill('M-17 0Q-8 -10 0 -5Q8 -10 17 0Q0 3 -17 0Z', c) + fill('M-13 3Q0 6 13 3Q0 17 -13 3Z', c), x, y, k)

/** What the figure holds: a shaft from behind the egg, leaning outwards. */
const TILT = 9
const staff = (head, c, from = 0, w = 7, len = 330) => put(line(`M0 ${from}V${len}`, c, w) + head, 342, 64, 1, TILT)
const sleeve = (d, m) => clip(BODY, line(d, P, 12)) + fill(d, m)
const hand = (m, a, x = 303, y = 348) =>
  sleeve(`M${x - 13} ${y + 20}C${x - 16} ${y + 74} ${x - 40} ${y + 104} ${x - 66} ${y + 110}C${x - 92} ${y + 116} ${x - 88} ${y + 150} ${x - 60} ${y + 148}C${x - 12} ${y + 146} ${x + 16} ${y + 92} ${x + 15} ${y + 24}Z`, m)
  + line(`M${x - 14} ${y + 22}L${x + 15} ${y + 26}`, a, 11) + fill(egg(x, y, 20, 0.15, 0.82), P) + line(egg(x, y, 20, 0.15, 0.82), m, 5)
  + line(`M${x - 12} ${y - 2}H${x + 3}M${x - 12} ${y + 7}H${x + 2}`, m, 3.5)

const row = (n, y, step, f) => Array.from({ length: n }, (_, i) => f(X + (i - (n - 1) / 2) * step, y, i)).join('')
/** The king's crown: the broken half of a shell, worn upside down. */
function crown(m, { low = 274, top = 150, half = 84, flare = 12, teeth = 5, h = 52 } = {}) {
  let d = `M${X - half} ${low}Q${X - half - 10} ${(low + top) / 2 + 20} ${X - half - flare} ${top}`
  const wide = 2 * (half + flare)
  for (let i = 0; i < teeth; i++) {
    const x0 = X - half - flare + (i * wide) / teeth
    d += `L${n2(x0 + wide / teeth / 2)} ${top + h}L${n2(x0 + wide / teeth)} ${top}`
  }
  return { d: d + `Q${X + half + 10} ${(low + top) / 2 + 20} ${X + half} ${low}Q${X} ${low - 34} ${X - half} ${low}Z`, tips: Array.from({ length: teeth + 1 }, (_, i) => X - half - flare + (i * wide) / teeth), top }
}

const GUARDS = [
  // ♠ under his bearskin he sees only what comes along the floor
  (m, a) => {
    const fur = egg(X, 170, 146, 0, 0.74)
    return staff(fill('M-7 26V-34L0 -50L7 -34V26Z', m) + fill('M5 -22Q40 -30 44 10Q26 -4 5 6Z', m) + fill('M-5 -14L-26 -4L-5 6Z', a), m)
      + body(m,
        rect(60, 436, 280, 110, m) + line(`M${X - 84} 430L${X + 10} 540M${X + 84} 430L${X - 10} 540`, P, 15) + rect(60, 422, 280, 15, a) + dot(X, 478, 15, a),
        line(`M${X - 92} 300Q${X - 70} 400 ${X} 404Q${X + 70} 400 ${X + 92} 300`, a, 7)
        + eye(X - 36, 322, m, { flip: -1, look: 0.8, lid: 0.3 }) + eye(X + 40, 322, m, { look: 0.8, lid: 0.3, flip: 1 })
        + line(`M${X + 2} 332Q${X + 20} 352 ${X + 2} 358`, m, 5.5) + line(`M${X - 14} 380H${X + 18}`, m, 6))
      + fill(fur, m) + fill(blast(outline(fur), X, 320, { first: 62, grow: 1.16, count: 26, stretch: 1.1, max: 7, rim: 8, rings: 12 }), P)
      + fill(egg(X - 84, 142, 46, -0.14, 0.42), a) + hand(m, a)
  },
  // ♥ the gallant
  (m, a) => {
    const hat = `M${X - 104} 292C${X - 146} 176 ${X - 50} 106 ${X + 34} 116C${X + 116} 126 ${X + 146} 206 ${X + 104} 292Q${X} 236 ${X - 104} 292Z`
    return staff(pip(1, 0, -4, 40, m) + fill('M2 108Q8 72 40 66Q38 102 2 108Z', a), a, 30, 6)
      + body(m, Array.from({ length: 9 }, (_, i) => rect(X - 126 + i * 28, 440, 14, 110, a)).join('')
        + fill(`M60 418H340V448Q${X} 500 60 448Z`, m) + row(7, 452, 31, (x, y, i) => dot(x, y + 14 - Math.abs(i - 3) ** 2 * 2.4, 12, P, Math.PI)),
        mir(fill(`M${X - 124} 250Q${X - 76} 262 ${X - 80} 320Q${X - 82} 356 ${X - 124} 372Z`, a))
        + eye(X - 34, 324, a, { flip: -1, look: 0.5 }) + shut(X + 38, 320, a) + nose(a, { side: -1, len: 42 }) + line(`M${X - 18} 390Q${X + 12} 406 ${X + 34} 380`, a, 6) + dot(X + 54, 362, 12, m))
      + fill(`M${X - 64} 160C${X - 104} 60 ${X - 10} 10 ${X + 92} 44C${X + 64} 50 ${X + 70} 64 ${X + 42} 64C${X + 48} 80 ${X + 14} 76 ${X - 2} 92C${X - 26} 108 ${X - 36} 130 ${X - 40} 160Z`, a)
      + line(`M${X - 54} 150C${X - 70} 90 ${X - 20} 52 ${X + 40} 48`, P, 4)
      + fill(hat, m) + line(`M${X - 92} 262Q${X} 212 ${X + 92} 262`, P, 7) + hand(m, a)
  },
  // ♣ asleep on his feet
  (m, a) => {
    const top = 92
    return staff(pip(2, 0, -14, 40, m), m, 20)
      + body(m, rect(60, 430, 280, 120, m) + Array.from({ length: 4 }, (_, i) => line(`M${X - 52 + i * 3} ${452 + i * 20}H${X + 52 - i * 3}`, P, 6)).join('') + rect(X - 5, 430, 10, 120, a) + rect(60, 418, 280, 14, a),
        shut(X - 42, 326, m, 21) + shut(X + 42, 326, m, 21) + line(`M${X - 4} 318L${X - 9} 356Q${X - 8} 364 ${X + 8} 361`, m, 5.5) + fill(egg(X + 4, 389, 10, 0, 0.85), m)
        + mir(dot(X - 64, 362, 12, a)))
      + fill(`M${X - 88} ${top}Q${X} ${top - 26} ${X + 88} ${top}L${X + 100} 262Q${X} 232 ${X - 100} 262Z`, m)
      + fill(`M${X - 104} 250Q${X} 222 ${X + 104} 250L${X + 112} 292Q${X} 254 ${X - 112} 292Z`, a)
      + line(`M${X - 86} 112Q${X} 88 ${X + 86} 112`, P, 6) + pip(2, X, 170, 46, P) + dot(X, 56, 30, a) + hand(m, a)
  },
  // ♦ the joker of the guardroom, in a paper hat
  (m, a) => {
    let check = ''
    for (let r = 0; r < 4; r++) for (let i = -3; i <= 3; i++) {
      const x = X + (i + (r % 2) / 2) * 52, y = 436 + r * 34
      check += fill(`M${x} ${y - 34}L${x + 26} ${y}L${x} ${y + 34}L${x - 26} ${y}Z`, r % 2 ? a : m)
    }
    return staff(fill('M-4 -36L-4 54L-70 9Z', m) + fill('M-4 -2L-4 54L-36 32Z', a) + dot(0, -46, 11, a), a, -40, 6)
      + body(m, check + [0, 1].map(i => dot(X, 452 + i * 36, 7, P)).join(''),
        eye(X - 38, 324, a, { flip: -1, look: -0.9 }) + eye(X + 38, 324, a, { look: -0.9 }) + nose(a, { side: 1, len: 38 }) + line(`M${X - 42} 374Q${X - 6} 412 ${X + 40} 372`, a, 6) + line(`M${X - 51} 380L${X - 35} 368`, a, 5))
      + fill(`M${X - 12} 62L${X + 92} 250H${X - 112}Z`, m) + fill(`M${X - 12} 62L${X + 18} 250H${X - 112}Z`, a)
      + fill(`M${X - 150} 218Q${X - 50} 236 ${X - 10} 196Q${X + 40} 236 ${X + 140} 210L${X + 104} 284Q${X} 256 ${X - 110} 290Z`, m)
      + line(`M${X - 10} 200V258`, P, 5) + hand(m, a)
  },
]

const QUEENS = [
  // ♠ has heard it before
  (m, a) => {
    const bob = `M${X} 146C${X - 86} 146 ${X - 130} 216 ${X - 134} 300C${X - 136} 350 ${X - 130} 392 ${X - 140} 420Q${X - 84} 428 ${X - 74} 372L${X - 76} 292Q${X} 268 ${X + 76} 292L${X + 74} 372Q${X + 84} 428 ${X + 140} 420C${X + 130} 392 ${X + 136} 350 ${X + 134} 300C${X + 130} 216 ${X + 86} 146 ${X} 146Z`
    return mir(pip(0, X - 74, 138, 26, a, -24) + pip(0, X - 40, 116, 32, m, -12)) + pip(0, X, 96, 46, a)
      + body(m, rect(60, 436, 280, 110, m) + pip(0, X, 490, 20, a),
        eye(X - 38, 326, m, { flip: -1, lid: 0.6, look: 0.7, w: 23 }) + eye(X + 38, 326, m, { lid: 0.6, look: 0.7, w: 23 })
        + line(`M${X - 4} 322L${X - 9} 364Q${X - 10} 372 ${X + 6} 370`, m, 5.5) + lips(X + 2, 400, a, 1.15))
      + fill(bob, m) + line(`M${X - 96} 250C${X - 84} 204 ${X - 56} 180 ${X - 26} 174`, P, 6)
      + row(9, 436, 27, (x, y, i) => { const a1 = (i - 4) * 0.13, yy = y + 16 - Math.abs(i - 4) ** 2 * 1.5, e = egg(x, yy, 27, Math.PI - a1, 0.62); return fill(e, P) + line(e, m, 5) })
  },
  // ♥ a beehive of eggs
  (m, a) => {
    let hive = ''
    for (const [n, y, s, step] of [[2, 86, 30, 42], [3, 126, 32, 46], [4, 170, 34, 50], [5, 216, 35, 49]])
      hive += row(n, y, step, (x, yy, i) => { const e = egg(x, yy + Math.abs(i - (n - 1) / 2) * 5, s, (i - (n - 1) / 2) * 0.28); return fill(e, m) + line(e, P, 5) })
    const gown = `M60 408C${X - 90} 400 ${X - 20} 408 ${X} 452C${X + 20} 408 ${X + 90} 400 340 408V540H60Z`
    const scales = [3, 2, 1, 0].map(k => row(k % 2 ? 7 : 8, 452 + k * 25, 34, (x, y) => { const e = egg(x, y, 21, Math.PI, 0.8); return fill(e, k % 2 ? a : m) + line(e, P, 3.5) })).join('')
    return body(m, fill(gown, m) + clip(gown, scales) + line(gown, m, 9),
      eye(X - 38, 326, a, { flip: -1, look: -0.3, lid: 0.3, w: 22 }) + eye(X + 38, 326, a, { look: -0.3, lid: 0.3, w: 22 }) + nose(a, { side: 1, len: 42 }) + put(fill(SUITS[1], m), X, 398, 17)
      + dot(X + 62, 374, 5, a))
      + hive + mir(dot(X - 112, 268, 25, m, -0.5) + line(egg(X - 112, 268, 25, -0.5), P, 5)) + pip(1, X, 42, 24, a)
      + mir(line(`M${X - 104} 350V366`, a, 5) + pip(1, X - 104, 380, 15, a))
  },
  // ♣ laughs at everything
  (m, a) => {
    const fan = Array.from({ length: 7 }, (_, i) => fill(egg(0, -47, 36, 0, 0.44), i % 2 ? a : m, `transform="rotate(${-75 + i * 25})"`)).join('')
    return mir(dot(X - 74, 124, 43, m, -0.6) + line(`M${X - 102} 130Q${X - 80} 108 ${X - 58} 100M${X - 90} 148Q${X - 68} 126 ${X - 46} 120`, P, 5)) + pip(2, X, 104, 46, a)
      + fill(`M${X - 112} 384C${X - 146} 220 ${X - 80} 142 ${X} 142C${X + 80} 142 ${X + 146} 220 ${X + 112} 384Z`, m)
      + body(m, rect(60, 436, 280, 120, m) + row(6, 464, 38, (x, y) => pip(2, x, y, 15, P)) + row(5, 499, 38, (x, y) => pip(2, x, y, 15, a)),
        mir(line(`M${X - 66} 332Q${X - 42} 302 ${X - 20} 332`, m, 6.5) + dot(X - 72, 362, 13, a)) + line(`M${X + 2} 334Q${X - 12} 358 ${X + 6} 360`, m, 5.5)
        + fill(`M${X - 38} 376Q${X} 387 ${X + 38} 376Q${X + 30} 424 ${X} 424Q${X - 30} 424 ${X - 38} 376Z`, m) + fill(`M${X - 20} 410Q${X} 394 ${X + 20} 410Q${X + 10} 420 ${X} 420Q${X - 10} 420 ${X - 20} 410Z`, a)
        + fill(`M${X} 226Q${X - 20} 292 ${X - 124} 304V190H${X + 124}V304Q${X + 20} 292 ${X} 226Z`, m))
      + put(fan, 314, 262, 1, 4) + line(`M314 262L304 340`, a, 8) + hand(m, a)
  },
  // ♦ the cool one, under the hat
  (m, a) => {
    const brim = egg(0, 0, 150, Math.PI / 2, 0.36)
    return body(m, fill(`M60 420L${X} 500L340 420V560H60Z`, m) + fill(`M${X - 124} 356L${X - 2} 512L${X - 64} 540L${X - 130} 470ZM${X + 124} 356L${X + 2} 512L${X + 64} 540L${X + 130} 470Z`, a) + dot(X, 512, 9, P)
        + [-2, -1, 1, 2].map(i => pip(3, X + i * 27, 452 - i * i * 7, 13, m)).join('') + pip(3, X, 460, 19, a),
      eye(X - 32, 330, a, { flip: -1, look: -0.8, lid: 0.5, w: 24 }) + eye(X + 46, 330, a, { look: -0.8, lid: 0.5, w: 24 }) + line(`M${X + 2} 322L${X - 6} 368Q${X - 6} 376 ${X + 10} 373`, a, 5.5) + lips(X + 8, 406, m, 1.25)
      + dot(X + 46, 368, 5, a) + fill(`M${X - 128} 200H${X - 20}Q${X - 74} 290 ${X - 70} 322Q${X - 68} 360 ${X - 96} 366Q${X - 78} 340 ${X - 128} 330Z`, a))
      + put(pip(3, -48, -106, 27, a, -18) + pip(3, 48, -106, 27, a, 18) + pip(3, 0, -132, 38, m)
        + fill('M-86 0C-84 -74 -56 -102 0 -98C56 -102 84 -74 86 0Z', m) + fill('M-88 8C-88 -12 -87 -26 -85 -36Q0 -14 85 -36C87 -26 88 -12 88 8Z', P) + fill(brim, a), X + 8, 252, 1, 14)
  },
]

const KINGS = [
  // ♠ beard like a spade
  (m, a) => {
    const c = crown(m)
    const beard = `M${X} 364C${X - 20} 352 ${X - 60} 356 ${X - 112} 330C${X - 124} 410 ${X - 60} 460 ${X} 516C${X + 60} 460 ${X + 124} 410 ${X + 112} 330C${X + 60} 356 ${X + 20} 352 ${X} 364Z`
    return staff(fill('M-9 90V-20L0 -44L9 -20V90Z', m) + line('M-34 92H34', a, 11) + dot(0, 130, 12, a), m, 90, 9)
      + body(m, rect(60, 366, 280, 190, m),
        clip(BODY, rect(X, 200, 200, 330, a))
        + eye(X - 40, 322, m, { flip: -1, lid: 0.45 }) + eye(X + 40, 322, m, { lid: 0.45 }) + line(`M${X - 68} 298L${X - 18} 306M${X + 68} 298L${X + 18} 306`, m, 9)
        + line(`M${X} 306V356`, m, 6))
      + clip(BODY, line(beard, P, 12)) + fill(beard, m)
      + line(`M${X - 22} 386Q${X} 378 ${X + 22} 386`, P, 6) + [0, 1, 2].map(i => mir(line(`M${X - 18 - i * 24} ${412 - i * 10}Q${X - 14 - i * 16} ${450 - i * 8} ${X - 6 - i * 12} ${484 - i * 14}`, P, 4.5))).join('')
      + fill(c.d, m) + c.tips.map(x => dot(x, c.top - 8, 13, a)).join('') + pip(0, X, 228, 19, P) + mir(dot(X - 52, 234, 9, P)) + hand(m, a)
  },
  // ♥ the good one
  (m, a) => {
    const c = crown(m, { teeth: 3, h: 64, top: 146 })
    const curls = [[-96, 352, 22], [-92, 388, 24], [-72, 424, 26], [-40, 450, 27], [0, 460, 28], [-54, 396, 22], [-24, 420, 23]]
    return staff(pip(1, 0, 4, 40, m) + line('M-16 62H16', m, 9), a, 46, 8)
      + body(m, rect(60, 408, 280, 150, m),
        clip(BODY, rect(X, 200, 200, 330, m)) + shut(X - 40, 324, a, 20, -12) + shut(X + 40, 324, a, 20, -12) + fill(egg(X, 346, 19, 0, 0.8), P) + line(egg(X, 346, 19, 0, 0.8), a, 5.5))
      + curls.map(([x, y, s], n) => { const e = k => egg(X + k * x, y, s, Math.PI - k * x * 0.006, 0.86); return [1, ...(x && n ? [-1] : [])].map(k => fill(e(k), a) + line(e(k), P, 4)).join('') }).join('')
      + line(`M${X - 22} 380Q${X} 398 ${X + 22} 380`, a, 6.5)
      + fill(c.d, m) + c.tips.map(x => pip(1, x, c.top - 10, 17, a)).join('') + row(5, 236, 34, (x, y, i) => dot(x, y + (i - 2) ** 2 * 2.6, 11, P)) + hand(m, a)
  },
  // ♣ moustache first
  (m, a) => {
    const c = crown(m, { teeth: 4, h: 40, top: 160 })
    return staff(dot(0, 10, 34, a) + line('M-32 18H32', P, 5) + pip(2, 0, -42, 20, m), m, 40, 8)
      + body(m, rect(60, 446, 280, 110, m) + row(7, 470, 36, (x, y) => dot(x, y, 12, P, Math.PI)) + row(6, 504, 36, (x, y) => dot(x, y, 12, a, Math.PI)),
        clip(BODY, rect(X, 200, 200, 246, a))
        + eye(X - 42, 320, m, { flip: -1, look: -0.6, up: 1, lid: 0.1 }) + eye(X + 42, 320, m, { look: -0.6, up: 1, lid: 0.1 }) + line(`M${X - 66} 288Q${X - 42} 272 ${X - 20} 290M${X + 66} 288Q${X + 42} 272 ${X + 20} 290`, m, 8)
        + fill(egg(X, 346, 20, 0, 0.8), P) + line(egg(X, 346, 20, 0, 0.8), m, 5.5) + line(`M${X - 12} 414H${X + 12}`, m, 6))
      + mir(fill(`M${X} 364C${X - 26} 348 ${X - 56} 370 ${X - 82} 382C${X - 108} 392 ${X - 122} 362 ${X - 104} 342C${X - 144} 346 ${X - 142} 420 ${X - 92} 418C${X - 52} 416 ${X - 20} 406 ${X} 386Z`, m))
      + fill(c.d, m) + c.tips.map(x => dot(x, c.top - 10, 17, a)).join('') + pip(2, X, 226, 20, P) + hand(m, a)
  },
  // ♦ counts his money
  (m, a) => {
    const c = crown(m, { teeth: 5, h: 78, top: 120, flare: 10 })
    return staff(fill('M4 -28C40 -40 58 -8 50 40C34 18 22 14 4 16Z', m) + fill('M-4 -28C-40 -40 -58 -8 -50 40C-34 18 -22 14 -4 16Z', a) + pip(3, 0, -38, 18, m), a, -20, 7)
      + body(m, '',
        rect(X, 200, 200, 330, m) + eye(X - 40, 322, a, { flip: -1, look: 0.7, lid: 0.35 }) + `<circle cx="${X + 42}" cy="322" r="34" fill="${P}" stroke="${a}" stroke-width="7"/>` + eye(X + 42, 322, a, { look: 0.7, lid: 0.35 }) + line(`M${X + 72} 340Q${X + 92} 380 ${X + 84} 446`, a, 4)
        + line(`M${X - 64} 292Q${X - 42} 278 ${X - 20} 290`, a, 8) + line(`M${X} 300V350L${X - 12} 364H${X + 4}`, a, 6) + fill(`M60 396L${X} 486L340 396V560H60Z`, a) + line(`M${X - 130} 386L${X} 484L${X + 130} 386`, P, 6) + dot(X, 508, 7, P))
      + fill(`M${X} 378C${X - 30} 372 ${X - 60} 384 ${X - 84} 372C${X - 66} 410 ${X - 30} 410 ${X} 394C${X + 30} 410 ${X + 66} 410 ${X + 84} 372C${X + 60} 384 ${X + 30} 372 ${X} 378Z`, a)
      + fill(SUITS[3], P, `transform="translate(${X} 444) scale(40 54)"`) + fill(SUITS[3], a, `transform="translate(${X} 443) scale(33 46)"`)
      + fill(c.d, m) + [1, 2, 3, 4].map(i => c.tips[i]).map(x => pip(3, x, c.top - 12, 17, a)).join('') + [0, 5].map(i => pip(3, c.tips[i], c.top - 12, 17, a)).join('')
      + row(3, 236, 46, (x, y, i) => pip(3, x, y + (i === 1 ? -4 : 2), 18, P)) + hand(m, a)
  },
]

// a little smaller and to the left, out of the way of the lower corner
export function court(who, suit) {
  const drawn = [GUARDS, QUEENS, KINGS][who][suit](suit % 2 ? RED : INK, suit % 2 ? INK : RED)
  const wide = who === 1 && suit === 0 // her hair
  const k = wide ? 0.89 : 0.95
  return put(drawn, (wide ? 180 : 189) - X * k, wide ? 42 : 20, k)
}
