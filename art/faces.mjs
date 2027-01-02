// The faces of the deck: two inks on ivory, and the yolk, a third ink that only
// the wild cards get. Writes src/assets/world/faces.webp, 10 × 8 cells of 384 × 556.
//   node art/faces.mjs --lang world   only the cells with words, for every language but Chinese, into words-world.webp; the menu without its words, which the game writes itself; the order is WORDED in src/scene/faces.ts
//   node art/faces.mjs [--only 1,2,3] [--svg dir] [--png dir] [--fast]
// art/faces/glyphs.json holds outlines taken from Oswald and Smiley Sans (both OFL).
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { ace, number, LANG, W, H, INK, RED, PAPER, put, index } from './faces/parts.mjs'
import { court } from './faces/court.mjs'
import { joker } from './faces/jokers.mjs'
import { menu, title } from './faces/menu.mjs'
import { wild } from './faces/wild.mjs'

const art = dirname(fileURLToPath(import.meta.url))
const [COLS, ROWS] = LANG ? [8, 3] : [10, 8]
const WORDED = [52, 53, ...Array.from({ length: 22 }, (_, i) => 55 + i)]

function card(t) {
  const rank = t >> 2, suit = t & 3
  const ink = suit % 2 ? RED : INK
  const middle = rank === 12 ? ace(suit, ink) : rank >= 9 ? court(rank - 9, suit) : number(rank + 2, suit, ink)
  return middle + index(rank, suit, ink)
}

function back() {
  const inner = readFileSync(join(art, 'back.svg'), 'utf8').replace(/^<svg[^>]*>/, '').replace('</svg>', '')
  // the back is 360 × 500, the cell 4 % taller
  return put(inner, 0, 0, W / 360, 0, H / 500)
}

function cell(i) {
  if (i < 52) return card(i)
  if (i < 54) return joker(i === 53)
  if (i === 54) return back()
  if (i < 57) return title(i - 55)
  if (i < 63) return menu(i - 57)
  if (i < 76) return wild(i - 63)
  if (i === 76) return menu(6)
  return ''
}

// ------------------------------------------------ on paper
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : '' }
const run = promisify(execFile)
const dir = mkdtempSync(join(tmpdir(), 'gd-faces-'))
const f = name => join(dir, name)
const fast = process.argv.includes('--fast')
const Z = fast ? 1 : 3
const big = `${W * Z}x${H * Z}`
const svgDir = arg('--svg') || dir
mkdirSync(svgDir, { recursive: true })

if (!fast) {
  // the same stock and the same press as the card back, a little quieter
  execFileSync('magick', ['-size', big, 'xc:gray50', '-seed', '7', '-attenuate', '1.2', '+noise', 'Gaussian', '-colorspace', 'gray', '-blur', '0x2.2',
    '-auto-level', '+level', '42%,58%', f('grain.png')])
  execFileSync('magick', ['-size', '96x139', 'xc:gray50', '-seed', '3', '+noise', 'Gaussian', '-colorspace', 'gray', '-blur', '0x2.5', '-auto-level',
    '-resize', `${big}!`, '+level', '44%,56%', f('cloud.png')])
}

async function print(i) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${PAPER}"/>${cell(i)}</svg>\n`
  const src = join(svgDir, `${i}.svg`), out = f(`${i}.png`)
  writeFileSync(src, svg)
  if (fast) return run('rsvg-convert', ['-w', String(W), '-o', out, src])
  const p = f(`p${i}.png`)
  await run('rsvg-convert', ['-w', String(W * Z), '-o', p, src])
  const roll = `+${(i * 311) % (W * Z)}+${(i * 577) % (H * Z)}`
  const lay = ['-compose', 'Overlay', '-composite']
  await run('magick', [p,
    '(', f('grain.png'), '-roll', roll, ')', ...lay,
    '(', f('cloud.png'), '-roll', roll, ')', ...lay,
    '(', p, '-colorspace', 'sRGB', '-channel', 'B', '-separate', '-auto-level', '-blur', '0x1.9', '-shade', '135x30', '-colorspace', 'gray', '+level', '32%,68%', ')', ...lay,
    '-filter', 'Lanczos', '-resize', `${W}x${H}!`, '-depth', '8', '-strip', out])
  rmSync(p)
}

const only = arg('--only')
const todo = only ? only.split(',').map(Number) : LANG ? WORDED : Array.from({ length: COLS * ROWS }, (_, i) => i)
const queue = [...todo]
await Promise.all(Array.from({ length: Math.min(8, cpus().length) }, async () => {
  while (queue.length) await print(queue.shift())
}))

const png = arg('--png')
if (png) {
  mkdirSync(png, { recursive: true })
  for (const i of todo) execFileSync('cp', [f(`${i}.png`), join(png, `${i}.png`)])
}
if (!only) {
  const world = join(art, '..', 'src', 'assets', 'world')
  mkdirSync(world, { recursive: true })
  execFileSync('magick', ['montage', ...todo.map(i => f(`${i}.png`)), '-tile', `${COLS}x${ROWS}`, '-geometry', `${W}x${H}+0+0`, '-depth', '8', f('all.png')])
  execFileSync('cwebp', ['-quiet', '-q', '93', '-m', '6', '-sharp_yuv', f('all.png'), '-o', join(world, LANG ? `words-${LANG}.webp` : 'faces.webp')])
}
rmSync(dir, { recursive: true })
