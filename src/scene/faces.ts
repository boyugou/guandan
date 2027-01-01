// The picture with all faces. Until the printed one is there, a plain one is drawn here.

import * as THREE from 'three';
import { arrive } from '../arrive';
import type { Lang } from '../lang';
import { CELL, COLS, ROWS } from './card';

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
  for (const [i, t] of [[55, '掼'], [56, '蛋'], [57, '开局'], [58, '接着打'], [59, '开房间'], [60, '座位规矩'], [61, '设置'], [62, '进房间'], [CELL.practice, '练牌']] as const) word(i, t, i % 2 === 1);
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

/** The cells with words on them, in the order of the pictures `words-en.webp` and so on, eight in a row. art/faces.mjs prints both. */
const WORDED = [52, 53, ...Array.from({ length: 22 }, (_, i) => 55 + i)];

/** The faces with the words of another language laid over the Chinese ones. Without a picture of its own it keeps those. */
async function worded(image: HTMLCanvasElement | HTMLImageElement, lang: Lang, which: (cell: number) => boolean) {
  const url = picture(`words-${lang}`);
  if (!url) return image;
  const words = new Image();
  words.src = url;
  await words.decode();
  const c = document.createElement('canvas');
  [c.width, c.height] = [image.width, image.height];
  const g = c.getContext('2d')!;
  g.drawImage(image, 0, 0);
  const [w, h] = [words.width / 8, words.height / 3];
  const [W, H] = [c.width / COLS, c.height / ROWS];
  WORDED.forEach((cell, i) => which(cell) && g.drawImage(words, (i % 8) * w, Math.floor(i / 8) * h, w, h, (cell % COLS) * W, Math.floor(cell / COLS) * H, W, H));
  return c;
}

export async function faces(size: number, lang: Lang, jokers: Lang): Promise<THREE.Texture> {
  arrive('stage');
  const url = picture('faces');
  let image: HTMLCanvasElement | HTMLImageElement;
  if (url) {
    image = new Image();
    image.src = url;
    await image.decode();
    arrive('faces');
  } else {
    await Promise.all([document.fonts.load('78px "GD Index"', 'Q'), document.fonts.load('62px "GD Display"', '掼')]);
    image = draw();
  }
  // no connection: then the Chinese faces do
  const plain = shrink(image, size);
  const joker = (cell: number) => cell === 52 || cell === 53;
  image = await worded(plain, lang, (c) => !joker(c)).then((i) => worded(i, jokers, joker)).catch(() => plain);
  const t = new THREE.Texture(image);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
