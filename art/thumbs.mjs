// The small pictures by which a place is chosen in the settings, taken from the running game, each from where one sees
// what only this place has:
// node art/thumbs.mjs http://localhost:5301/ [place…]   (needs cwebp; TO=<folder> keeps the large pictures there)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browser, open } from '../tests/browser/player.mjs';

// where the camera stands and where it looks, in cm; how wide it sees; how long after a bomb, if one comes down;
// which level is played, if the hour goes with it
const SHOTS = {
  yard: { at: [-7, 13, 24], to: [1, 9, -30], fov: 36, after: 1.9 },
  lamp: { at: [-3, 12, 18], to: [-13, 8, -30], fov: 36, after: 0.9 },
  feast: { at: [-10, 9, 24], to: [2, 12, -30], fov: 38, after: 0.8 },
  lake: { at: [4, 10, 24], to: [-4, 11, -30], fov: 36 },
  train: { at: [10, 12, 24], to: [-5, 11, -30], fov: 36 },
  stove: { at: [8, 12, 22], to: [19, 9, -30], fov: 36, after: 0.7 },
  market: { at: [-8, 9, 24], to: [3, 11, -30], fov: 36 },
  summit: { at: [2, 9, 22], to: [-5, 12, -30], fov: 36, hour: 11 },
  desk: { at: [-4, 10, 20], to: [-3, 10, -30], fov: 36, after: 1.2 },
};
const to = process.env.TO ?? mkdtempSync(join(tmpdir(), 'thumbs-'));
mkdirSync(to, { recursive: true });
const b = await browser();
for (const place of process.argv.length > 3 ? process.argv.slice(3) : Object.keys(SHOTS)) {
  const page = await open(b, process.argv[2], { prefs: { place }, viewport: { width: 768, height: 432 }, deviceScaleFactor: 1 });
  // at the seats nobody holds cards
  await page.evaluate(() => [...document.querySelectorAll('.unseen button')].find((x) => x.textContent.includes('人机对战')).click());
  await page.addStyleTag({ content: 'body > * > *:not(:has(canvas.world)):not(canvas.world), main { opacity: 0 !important; }' });
  await page.evaluate(({ at, to, fov }) => {
    const { stage } = document.querySelector('canvas.world');
    stage.target = () => ({ at, to, fov, shift: 0 });
    // the one who plays sits where the camera stands, and there is nothing to press
    for (const o of [stage.eggs[0].root, ...Object.values(stage.discs).map((d) => d.mesh)]) Object.defineProperty(o, 'visible', { get: () => false, set: () => {} });
  }, SHOTS[place]);
  await page.waitForTimeout(3500);
  const { after, hour } = SHOTS[place];
  if (hour) {
    await page.evaluate((hour) => document.querySelector('canvas.world').stage.world.tell(hour, true), hour);
    await page.waitForTimeout(500);
  }
  if (after) {
    await page.evaluate(() => {
      const { stage } = document.querySelector('canvas.world');
      window.struckAt = stage.clock;
      stage.world.strike(8, 2);
    });
    await page.waitForFunction((after) => document.querySelector('canvas.world').stage.clock - window.struckAt > after, after);
  }
  const png = join(to, `${place}.png`);
  await page.screenshot({ path: png });
  execFileSync('cwebp', ['-quiet', '-q', '80', '-resize', '256', '144', png, '-o', new URL(`../src/assets/places/thumb-${place}.webp`, import.meta.url).pathname]);
  await page.close();
}
await b.close();
process.exit(0);
