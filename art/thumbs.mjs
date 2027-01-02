// The small pictures by which a place is chosen in the settings, taken from the running game:
// node art/thumbs.mjs http://localhost:5301/ [place…]   (needs cwebp)
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browser, open } from '../tests/browser/player.mjs';

const to = mkdtempSync(join(tmpdir(), 'thumbs-'));
const b = await browser();
for (const place of process.argv.length > 3 ? process.argv.slice(3) : ['yard', 'lamp', 'feast', 'lake', 'train', 'stove', 'market']) {
  const page = await open(b, process.argv[2], { prefs: { place }, viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.evaluate(() => [...document.querySelectorAll('.unseen button')].find((x) => x.textContent.includes('牌局设置')).click());
  await page.addStyleTag({ content: 'main { opacity: 0 !important; }' });
  await page.waitForTimeout(3500);
  const png = join(to, `${place}.png`);
  await page.screenshot({ path: png, clip: { x: 0, y: 24, width: 400, height: 225 } });
  execFileSync('cwebp', ['-quiet', '-q', '80', '-resize', '256', '144', png, '-o', new URL(`../src/assets/places/thumb-${place}.webp`, import.meta.url).pathname]);
  await page.close();
}
await b.close();
