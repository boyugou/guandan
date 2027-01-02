// How outfits look in the game: six eggs at the real table as on the smallest phone, and each in the dressing room.
//   node art/seen.mjs <folder> <look>+<look>+…  [address of a running copy]      SIZE=844x390 PLACE=lamp
import { createServer } from 'vite';
import { browser, open } from '../tests/browser/player.mjs';

const [folder, list, url = 'http://localhost:5199/'] = process.argv.slice(2);
const looks = list.split('+');
const [width, height] = (process.env.SIZE ?? '568x320').split('x').map(Number);
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const { engine, Guest, FAST, quick } = await vite.ssrLoadModule('/tests/kit.ts');
const { Table } = await vite.ssrLoadModule('/src/table/table.ts');
const { SETTINGS } = await vite.ssrLoadModule('/src/table/settings.ts');
const { RULES } = await vite.ssrLoadModule('/src/engine/engine.ts');

const b = await browser();
const seat = (i) => looks[i % looks.length];
const table = new Table(engine, quick, { ...SETTINGS, rules: { ...RULES, people: 6 } }, undefined, FAST);
['房主', '安娜', '老伯', '小丽', '朵朵'].forEach((name, i) => {
  const g = new Guest(table, name, !i, `guest${i}`.padEnd(16, 'x'));
  g.say({ do: 'hello', v: 1, key: g.key, name, face: i, look: seat(i + 1), seats: 6 });
});
const page = await open(b, `${url}#join`, { viewport: { width, height }, deviceScaleFactor: 2, prefs: { name: '我', sound: 0, face: 0, look: seat(0), ...(process.env.PLACE && { place: process.env.PLACE }) } });
let line;
await page.routeWebSocket(/\/ws$/, (ws) => {
  const say = (line = table.enter((t) => ws.send(JSON.stringify(t)), false));
  ws.onMessage((m) => say(JSON.parse(m)));
  ws.onClose(() => say(null));
});
await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
for (let i = 0; i < 400 && table.sitters().some((s) => s.kind === 'empty'); i++) await page.waitForTimeout(50);
await page.waitForTimeout(2500);
await page.screenshot({ path: `${folder}/room.png` });
table.begin();
await page.waitForSelector('.who.six', { state: 'attached', timeout: 60000 });
await page.waitForTimeout(6000);
await page.screenshot({ path: `${folder}/table.png` });
console.log(JSON.stringify(await page.evaluate(() => { const { info } = document.querySelector('canvas.world').stage.renderer; return { triangles: info.render.triangles, calls: info.render.calls, textures: info.memory.textures }; })));
await page.close();
const own = await open(b, url, { viewport: { width: 844, height: 390 }, prefs: { face: 0, look: looks[0], sound: 0 } });
await own.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('设置') || x.ariaLabel?.includes('设置')).click());
await own.locator('.own-egg').last().click();
await own.waitForSelector('.wardrobe');
for (const look of looks) {
  await own.evaluate((look) => document.querySelector('canvas.world').stage.eggs[0].wear(look), look);
  await own.waitForTimeout(2500);
  await own.screenshot({ path: `${folder}/${look}.png` });
}
await b.close();
process.exit(0);
