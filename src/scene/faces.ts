// The picture with all faces. Until the printed one is there, a plain one is drawn here.

import * as THREE from 'three';
import { arrive } from '../arrive';
import type { Lang } from '../lang';
import { CELL, COLS, ROWS } from './card';
import { four } from '../suits';
import { pack } from './pack';
import { sized } from './sized';

const files = import.meta.glob<string>('../assets/world/*.webp', { eager: true, query: '?url', import: 'default' });
export const picture = (name: string) => files[`../assets/world/${name}.webp`];

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♠', '♥', '♣', '♦'];
function draw(): HTMLCanvasElement {
  const [w, h] = [256, 371];
  const c = document.createElement('canvas');
  [c.width, c.height] = [w * COLS, h * ROWS];
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8f3e6';
  g.fillRect(0, 0, c.width, c.height);
  const at = (i: number, f: () => void) => {
    g.save();
    g.translate((i % COLS) * w, Math.floor(i / COLS) * h);
    f();
    g.restore();
  };
  const face = (rank: string, suit: string, red: boolean, wild = false) => {
    if (wild) {
      g.fillStyle = '#c8321f';
      g.fillRect(0, 0, w, h);
    }
    g.fillStyle = wild ? '#f8f3e6' : red ? '#c8321f' : '#1d1a17';
    g.textAlign = 'center';
    g.font = `600 78px "GD Index"`;
    g.fillText(rank, 28, 78, 42);
    g.font = '52px sans-serif';
    g.fillText(suit + '\ufe0e', 28, 128);
    g.font = '170px sans-serif';
    g.fillText(suit + '\ufe0e', w * 0.58, h * 0.72);
  };
  for (let t = 0; t < 52; t++) at(t, () => face(RANKS[t >> 2], SUITS[t & 3], (t & 1) === 1));
  for (let r = 0; r < 13; r++) at(CELL.wild + r, () => face(RANKS[r], '♥', true, true));
  const word = (i: number, text: string, red: boolean) => at(i, () => {
    g.fillStyle = red ? '#c8321f' : '#1d1a17';
    g.font = '62px "GD Display"';
    g.textAlign = 'center';
    [...text].forEach((x, n) => g.fillText(x, 44, 74 + n * 64));
  });
  word(52, '小王', false);
  word(53, '大王', true);
  for (const [i, t] of [[55, '掼'], [56, '蛋'], [57, '人机对战'], [58, '继续牌局'], [59, '好友对战'], [61, '设置'], [62, '进房间'], [CELL.practice, '练牌']] as const) word(i, t, i % 2 === 1);
  at(CELL.back, () => {
    g.fillStyle = '#c8321f';
    g.fillRect(14, 14, w - 28, h - 28);
  });
  return c;
}

/** The same picture, no wider than that. Only for pictures without alpha. */
function shrink(image: HTMLCanvasElement | HTMLImageElement, widest: number) {
  if (image.width <= widest) return image;
  const c = document.createElement('canvas');
  [c.width, c.height] = [widest, Math.round((image.height * widest) / image.width)];
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, c.width, c.height);
  return c;
}

/** The cells with words on them that the table uses, in the order of `words-world.webp`, six in a row. art/faces.mjs prints it. */
const WORDED = [52, 53, 55, 56, ...Array.from({ length: 13 }, (_, i) => 63 + i)];

/** The faces for whoever does not read Chinese: one set for all languages, unless one has its own, as `words-xx.webp`. */
async function worded(image: HTMLCanvasElement | HTMLImageElement, lang: Lang, which: (cell: number) => boolean) {
  if (lang === 'zh') return image;
  const url = picture(`words-${lang}`) ?? picture('words-world');
  const words = new Image();
  words.src = url;
  await words.decode();
  const c = document.createElement('canvas');
  [c.width, c.height] = [image.width, image.height];
  const g = c.getContext('2d')!;
  g.drawImage(image, 0, 0);
  const [w, h] = [words.width / 6, words.height / 3];
  const [W, H] = [c.width / COLS, c.height / ROWS];
  WORDED.forEach((cell, i) => which(cell) && g.drawImage(words, (i % 6) * w, Math.floor(i / 6) * h, w, h, (cell % COLS) * W, Math.floor(cell / COLS) * H, W, H));
  return c;
}

/** Clubs in green and diamonds in blue, for whoever mixes up two suits of one colour. */
function fourColours(image: HTMLCanvasElement | HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  [c.width, c.height] = [image.width, image.height];
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  const [W, H] = [c.width / COLS, c.height / ROWS];
  const paint = (x: number, y: number, w: number, h: number, blue: boolean) => {
    const part = g.getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    const d = part.data;
    for (let i = 0; i < d.length; i += 4) {
      const [r, b] = [d[i], d[i + 2]];
      if (blue) {
        const much = Math.min(1, Math.max(0, (r - b - 30) / 60));
        d[i] = r + (b - r) * much;
        d[i + 1] += (70 - d[i + 1]) * much * 0.5;
        d[i + 2] = b + (r - b) * much;
      } else {
        const ink = 1 - Math.max(r, d[i + 1], b) / 255;
        d[i + 1] += 92 * ink * ink;
        d[i + 2] += 30 * ink * ink;
      }
    }
    g.putImageData(part, Math.round(x), Math.round(y));
  };
  for (let t = 0; t < 52; t++) {
    if ((t & 3) < 2) continue;
    const [x, y, blue] = [(t % COLS) * W, Math.floor(t / COLS) * H, (t & 3) === 3];
    // the people on the cards keep their clothes, only the corners change
    if (t >> 2 >= 9 && t >> 2 < 12) {
      paint(x, y, W * 0.25, H * 0.36, blue);
      paint(x + W * 0.75, y + H * 0.64, W * 0.25, H * 0.36, blue);
    } else paint(x, y, W, H, blue);
  }
  return c;
}

export async function faces(renderer: THREE.WebGLRenderer, size: number, lang: Lang, jokers: Lang): Promise<THREE.Texture> {
  arrive('stage');
  const url = picture('faces');
  let image: HTMLCanvasElement | HTMLImageElement;
  if (url) {
    image = await sized('faces.webp', url, async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    });
    arrive('faces');
  } else {
    await Promise.all([document.fonts.load('78px "GD Index"', 'Q'), document.fonts.load('62px "GD Display"', '掼')]);
    image = draw();
  }
  // no connection: then the Chinese faces do
  const plain = shrink(image, size);
  const joker = (cell: number) => cell === 52 || cell === 53;
  image = await worded(plain, lang, (c) => !joker(c)).then((i) => worded(i, jokers, joker)).catch(() => plain);
  if (four.peek()) image = fourColours(image);
  const t = new THREE.Texture(image);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return pack(renderer, t);
}
