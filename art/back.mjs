// The card back: an egg struck on the table, and the blow running outwards
// through rings of eggs. Writes art/back.svg, src/assets/back.webp and back-large.webp.
//   node art/back.mjs [--draft file.png]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const art = dirname(fileURLToPath(import.meta.url))
const W = 360, H = 500, CX = W / 2, CY = H / 2
const INK = '#c8321f', PAPER = '#f8f3e6'
const MARGIN = 20, CORNER = 12
const n2 = v => +v.toFixed(2)

/** An egg of half length s with its point turned by a from straight up. */
function egg(x, y, s, a = 0) {
  const at = (px, py) => `${n2(x + s * (px * Math.cos(a) - py * Math.sin(a)))} ${n2(y + s * (px * Math.sin(a) + py * Math.cos(a)))}`
  const w = 0.76
  return `M${at(0, -1)}C${at(w * 0.62, -1)} ${at(w, -0.3)} ${at(w, 0.24)}C${at(w, 0.7)} ${at(w * 0.58, 1)} ${at(0, 1)}`
    + `C${at(-w * 0.58, 1)} ${at(-w, 0.7)} ${at(-w, 0.24)}C${at(-w, -0.3)} ${at(-w * 0.62, -1)} ${at(0, -1)}Z`
}

const COUNT = 24, STRETCH = 1.24, GROW = 1.165
const spots = []
for (let r = 69, ring = 0; r < 330; r *= GROW, ring++)
  for (let i = 0; i < COUNT; i++) {
    const t = ((i + (ring % 2) / 2) / COUNT) * 2 * Math.PI + Math.PI / 2
    spots.push([r * Math.cos(t), r * Math.sin(t) * STRETCH])
  }
let blast = ''
for (const [dx, dy] of spots) {
  const gap = Math.min(...spots.map(([x, y]) => Math.hypot(x - dx, y - dy) || 999))
  // the blow swells, then dies away towards the edge of the card
  const edge = Math.min(CX - MARGIN - Math.abs(dx), CY - MARGIN - Math.abs(dy))
  const size = Math.min(gap * 0.535, 15.5) * Math.min(1, 0.22 + edge / 75)
  if (edge < 9) continue
  blast += egg(CX + dx, CY + dy, size, Math.atan2(dy, dx) + Math.PI / 2)
}

// one fracture through the egg, a sliver that opens in the middle
const S = 55
const spine = [[0.5, -0.93, 0], [0.2, -0.5, 0.03], [0.36, -0.3, 0.045], [-0.1, 0.02, 0.06], [0.1, 0.2, 0.05], [-0.34, 0.58, 0.035], [-0.3, 0.72, 0.03], [-0.52, 0.98, 0]]
const side = k => spine.map(([x, y, w]) => `${n2(CX + S * (x + k * w))} ${n2(CY + S * (y + k * w * 0.6))}`)
const fracture = `M${side(1).join('L')}L${side(-1).reverse().join('L')}Z`

const panel = `<rect x="${MARGIN}" y="${MARGIN}" width="${W - 2 * MARGIN}" height="${H - 2 * MARGIN}" rx="${CORNER}"`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${PAPER}"/>`
  + `${panel} fill="${INK}"/><path fill="${PAPER}" d="${blast}${egg(CX, CY, S)}"/><path fill="${INK}" d="${fracture}"/></svg>\n`
writeFileSync(join(art, 'back.svg'), svg)

// ------------------------------------------------ on paper
const dir = mkdtempSync(join(tmpdir(), 'gd-back-'))
const f = name => join(dir, name)
const magick = (...a) => execFileSync('magick', a)
const big = `${W * 4}x${H * 4}`
execFileSync('rsvg-convert', ['-w', String(W * 4), '-o', f('print.png'), join(art, 'back.svg')])
// ink = white where the print is
magick(f('print.png'), '-colorspace', 'sRGB', '-channel', 'B', '-separate', '-negate', '-auto-level', f('ink.png'))
// fibres of the stock, and the ink lying a little unevenly on them
magick('-size', big, 'xc:gray50', '-seed', '7', '-attenuate', '1.2', '+noise', 'Gaussian', '-colorspace', 'gray', '-blur', '0x2.6', '-auto-level',
  '+level', '38%,62%', f('grain.png'))
magick('-size', `${W / 4}x${H / 4}`, 'xc:gray50', '-seed', '3', '+noise', 'Gaussian', '-colorspace', 'gray', '-blur', '0x2.5', '-auto-level',
  '-resize', `${big}!`, '+level', '42%,58%', f('cloud.png'))
// the press: type bites into the stock, so its edge catches light and shade
magick(f('ink.png'), '-negate', '-blur', '0x2.5', '-shade', '135x30', '-colorspace', 'gray', '+level', '30%,70%', f('bite.png'))
magick(f('print.png'), f('grain.png'), '-compose', 'Overlay', '-composite', f('cloud.png'), '-compose', 'Overlay', '-composite',
  f('bite.png'), '-compose', 'Overlay', '-composite', f('paper.png'))
const out = join(art, '..', 'src', 'assets')
mkdirSync(out, { recursive: true })
magick(f('paper.png'), '-filter', 'Lanczos', '-resize', `${W}x${H}!`, '-depth', '8', '-strip', f('final.png'))
const draft = process.argv.indexOf('--draft')
if (draft > 0) magick(f('final.png'), process.argv[draft + 1])
else execFileSync('cwebp', ['-quiet', '-q', '88', '-m', '6', '-sharp_yuv', f('final.png'), '-o', join(out, 'back.webp')])
if (draft < 0) {
  magick(f('paper.png'), '-filter', 'Lanczos', '-resize', `${W * 2}x${H * 2}!`, '-depth', '8', '-strip', f('large.png'))
  execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', '-sharp_yuv', f('large.png'), '-o', join(out, 'back-large.webp')])
}
rmSync(dir, { recursive: true })
