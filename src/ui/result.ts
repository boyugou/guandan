// The result of a match as one picture, to send into a chat: who won, how far both sides came, the biggest bomb. It is
// drawn on this device and goes nowhere by itself.
import { Phase, type Card } from '../engine/engine';
import { lang, LANGS, t } from '../lang';
import type { Scene } from '../table/protocol';
import { PATHS } from './card';
import { evening } from './moments';
import { portrait } from './place';
import { nameOf, RANKS, team } from './words';

export const SIZE = { w: 1080, h: 1350 };
const TEXT = `system-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif`;
const image = (src: string) => new Promise<HTMLImageElement | null>((done) => {
  const i = new Image();
  i.onload = () => done(i);
  i.onerror = () => done(null);
  i.src = src;
});

export async function picture(scene: Scene): Promise<Blob | null> {
  const look = scene.look;
  if (!look?.result || look.phase !== Phase.MatchOver) return null;
  await Promise.all([document.fonts.load('80px "GD Display"', t('掼蛋')), document.fonts.load('80px "GD Index"', 'A')]).catch(() => {});
  const c = Object.assign(document.createElement('canvas'), { width: SIZE.w, height: SIZE.h });
  const g = c.getContext('2d')!;
  const write = (text: string, x: number, y: number, font: string, color: string, width = SIZE.w, align: CanvasTextAlign = 'center') => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(text, x, y, width);
  };
  const ground = g.createRadialGradient(540, 420, 100, 540, 560, 950);
  ground.addColorStop(0, '#982a19');
  ground.addColorStop(1, '#5c130b');
  g.fillStyle = ground;
  g.fillRect(0, 0, SIZE.w, SIZE.h);
  g.fillStyle = '#ffc533';
  g.beginPath();
  g.arc(540, 368, 285, 0, 7);
  g.fill();
  write(t('掼蛋'), 60, 118, '72px "GD Display"', '#fff3dd', 400, 'left');
  write(new Date().toLocaleDateString(LANGS[lang.value].html, { year: 'numeric', month: 'long', day: 'numeric' }), 1020, 108, `32px ${TEXT}`, '#fff3ddcc', 300, 'right');
  const winner = look.winner as 0 | 1;
  const seats = scene.seats.map((s, i) => ({ s, i })).filter(({ s }) => s.kind !== 'empty');
  const row = async (side: number, at: number, y: number, size: number, step: number, font: number) => {
    const all = seats.filter(({ i }) => team(i) === side);
    for (const [n, { s }] of all.entries()) {
      const x = at + (n - (all.length - 1) / 2) * step;
      for (const i of await Promise.all(portrait(s).map(image))) if (i) g.drawImage(i, x - size / 2, y, size, size);
      write(s.name, x, y + size + font * 1.3, `600 ${font}px ${TEXT}`, '#fff3dd', step - 20);
    }
  };
  const six = scene.seats.length > 4;
  const level = (side: number) => side === winner && look.result!.passed ? t('过 A') : t('打到 {rank}', { rank: RANKS[look.result!.after[side]] });
  await row(winner, 540, six ? 315 : 255, six ? 330 : 390, six ? 300 : 330, 42);
  write(t('获胜'), 540, 852, '128px "GD Display"', '#ffd76e', 900);
  write(level(winner), 540, 910, `40px ${TEXT}`, '#fff3dd', 900);
  const rule = (y: number) => {
    g.fillStyle = '#fff3dd33';
    g.fillRect(60, y, 960, 2);
  };
  rule(945);
  // the other side, and beside it the biggest bomb if there was one
  const bomb = scene.story?.bomb;
  const mid = bomb ? 290 : 540;
  await row(1 - winner, mid, 960, 140, six ? 155 : 225, six ? 28 : 32);
  write(level(1 - winner), mid, 1190, `34px ${TEXT}`, '#fff3ddcc', 450);
  if (bomb) {
    const wild = (card: Card) => card === bomb.level * 4 + 1;
    // the last one is seen whole, and with it its seal
    const cards = [...bomb.move.cards].sort((a, b) => +wild(a) - +wild(b));
    const w = 88, h = 124, step = Math.min(w + 8, (450 - w) / Math.max(1, cards.length - 1));
    const from = 790 - ((cards.length - 1) * step + w) / 2;
    write(t('最大的炸弹'), 790, 992, `32px ${TEXT}`, '#fff3ddcc', 450);
    cards.forEach((card, i) => draw(g, card, from + i * step, 1012, w, h, wild(card)));
    write(t('{name}的{bomb}', { name: scene.seats[bomb.seat].name, bomb: nameOf(bomb.move) }), 790, 1190, `34px ${TEXT}`, '#fff3dd', 450);
  }
  const sum = evening(scene, false);
  if (sum) {
    rule(1222);
    g.font = `34px ${TEXT}`;
    // one line for those who won most, and one for the others, if it is too much for one
    const cut = g.measureText(sum).width > 960 ? sum.indexOf(t('，')) + t('，').length : 0;
    const lines = cut ? [sum.slice(0, cut), sum.slice(cut)] : [sum];
    lines.forEach((l, i) => write(l.trim(), 540, (cut ? 1268 : 1290) + i * 46, `34px ${TEXT}`, '#fff3dd', 960));
  }
  return new Promise((done) => c.toBlob(done, 'image/png'));
}

/** A card with its index only. */
function draw(g: CanvasRenderingContext2D, card: Card, x: number, y: number, w: number, h: number, wild: boolean) {
  g.fillStyle = '#fffaf0';
  g.strokeStyle = '#24140c55';
  g.beginPath();
  g.roundRect(x, y, w, h, 10);
  g.fill();
  g.stroke();
  const red = card === 53 || (card < 52 && (card & 3) % 2 === 1);
  g.fillStyle = red ? '#c8321f' : '#24140c';
  g.textAlign = 'left';
  if (card > 51) {
    g.font = '40px "GD Display"';
    g.fillText(t('王'), x + 10, y + 46);
    return;
  }
  g.font = '600 46px "GD Index"';
  g.fillText(RANKS[card >> 2], x + 10, y + 50, w - 20);
  g.save();
  g.translate(x + 10, y + 66);
  g.scale(0.46, 0.46);
  g.fill(new Path2D(PATHS[card & 3]));
  g.restore();
  if (!wild) return;
  // the seal says that it stands for another card
  g.fillStyle = '#c8321f';
  g.beginPath();
  g.roundRect(x + w - 36, y + h - 36, 30, 30, 6);
  g.fill();
  g.fillStyle = '#ffd76e';
  g.textAlign = 'center';
  g.font = `600 22px ${TEXT}`;
  g.fillText(t('配'), x + w - 21, y + h - 13);
}
