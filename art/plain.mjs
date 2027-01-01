// The figures of the deck for the plain table: kings, queens, guards, aces and the two jokers without their corners and
// without the paper, so that they can stand on any card. Writes src/assets/plain/court.webp, 6 × 3 cells of 200 × 328:
// J Q K A of ♠♥♣♦ one after the other, then the small and the big joker. The same drawings as in art/faces.mjs.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ace, blast, INK, RED } from './faces/parts.mjs'
import { court } from './faces/court.mjs'
import { figure } from './faces/jokers.mjs'

const dir = mkdtempSync(join(tmpdir(), 'gd-plain-'))
const out = new URL('../src/assets/plain/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
const cells = [...Array.from({ length: 16 }, (_, i) => i >> 2 === 3 ? ace(i & 3, i & 1 ? RED : INK) : court(i >> 2, i & 3)), figure(false), figure(true)]
const files = cells.map((s, i) => {
  const svg = join(dir, `${i}.svg`), png = join(dir, `${i}.png`)
  // the jokers reach further to the left, an ace is smaller
  const box = i >= 16 ? '36 0 340 557.6' : i >= 12 ? '52 34 280 459' : '50 0 334 547.8'
  writeFileSync(svg, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${s}</svg>`)
  execFileSync('rsvg-convert', ['-w', '200', '-h', '328', '-o', png, svg])
  return png
})
execFileSync('magick', ['montage', ...files, '-background', 'none', '-tile', '6x3', '-geometry', '200x328+0+0', '-depth', '8', join(dir, 'all.png')])
execFileSync('cwebp', ['-quiet', '-q', '82', '-alpha_q', '90', '-m', '6', '-sharp_yuv', join(dir, 'all.png'), '-o', join(out, 'court.webp')])
// The blow of the card back, from the middle of the table to its edges.
const [W, H] = [1600, 900]
const rays = blast([[[0, 0], [W, 0], [W, H], [0, H]]], W / 2, H / 2, { first: 250, grow: 1.13, count: 44, stretch: 1, max: 26, rim: -60, soft: 1 })
writeFileSync(join(out, 'burst.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><path fill="#fff" d="${rays.replace(/\d+\.\d+/g, (x) => String(Math.round(+x)))}"/></svg>\n`)
rmSync(dir, { recursive: true })
