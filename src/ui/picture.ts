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
  g.fillStyle = '#7c1a12';
  g.fillRect(0, 0, SIZE.w, SIZE.h);
  g.fillStyle = '#ffc533';
  g.beginPath();
  g.arc(540, 330, 250, 0, 7);
  g.fill();
  write(t('掼蛋'), 60, 110, '64px "GD Display"', '#fff3dd', 400, 'left');
  write(new Date().toLocaleDateString(LANGS[lang.value].html, { year: 'numeric', month: 'long', day: 'numeric' }), 1020, 104, `32px ${TEXT}`, '#fff3ddcc', 500, 'right');
  const winner = look.winner as 0 | 1;
  const seats = scene.seats.map((s, i) => ({ s, i })).filter(({ s }) => s.kind !== 'empty');
  const row = async (side: number, y: number, size: number) => {
    const all = seats.filter(({ i }) => team(i) === side);
    const wide = Math.min(300, 960 / all.length);
    for (const [n, { s }] of all.entries()) {
      const x = 540 + (n - (all.length - 1) / 2) * wide;
      for (const i of await Promise.all(portrait(s, side === winner ? 'gold' : undefined).map(image))) if (i) g.drawImage(i, x - size / 2, y, size, size);
      write(s.name, x, y + size + 44, `600 36px ${TEXT}`, '#fff3dd', wide - 24);
    }
  };
  await row(winner, 190, 220);
  write(t('获胜'), 540, 620, '120px "GD Display"', '#ffd76e');
  write(`${RANKS[look.result.after[winner]]} : ${RANKS[look.result.after[1 - winner]]}`, 540, 745, '600 96px "GD Index"', '#fff3dd');
  await row(1 - winner, 780, 130);
  const bomb = scene.story?.bomb;
  if (bomb) {
    const { cards } = bomb.move;
    const w = 92, h = 128, step = Math.min(w + 8, (900 - w) / Math.max(1, cards.length - 1));
    const from = 540 - ((cards.length - 1) * step + w) / 2;
    write(`${t('最大的炸弹')}${t('，')}${t('{name}的{bomb}', { name: scene.seats[bomb.seat].name, bomb: nameOf(bomb.move) })}`, 540, 1040, `34px ${TEXT}`, '#fff3ddcc', 960);
    cards.forEach((card, i) => draw(g, card, from + i * step, 1065, w, h));
  }
  const sum = evening(scene, false);
  if (sum) write(sum, 540, 1275, `34px ${TEXT}`, '#fff3dd', 980);
  return new Promise((done) => c.toBlob(done, 'image/png'));
}

/** A card with its index only. */
function draw(g: CanvasRenderingContext2D, card: Card, x: number, y: number, w: number, h: number) {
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
}
