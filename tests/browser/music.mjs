// The music by itself, with all other sound off, from the first touch in the settings on; and off again; and prefs from
// when it was only on or off: node tests/browser/music.mjs address
import { browser, done } from './player.mjs';

const b = await browser();
/** Everything that reaches the speakers also goes through a meter. */
const meter = () => {
  const plain = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...more) {
    if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) plain.call(this, (window.meter = new AnalyserNode(this.context, { fftSize: 32768 })));
    return plain.call(this, to, ...more);
  };
};
/** The loudest of some seconds, in dB. */
const loud = (page, seconds) => page.evaluate(async (seconds) => {
  let top = 0;
  for (let i = 0; i < seconds * 2; i++) {
    await new Promise((ok) => setTimeout(ok, 500));
    const d = new Float32Array(32768);
    window.meter?.getFloatTimeDomainData(d);
    top = Math.max(top, Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length));
  }
  return Math.round(20 * Math.log10(top + 1e-9));
}, seconds);

const address = process.argv[2] ?? 'http://localhost:5530/';
const context = await b.newContext({ viewport: { width: 844, height: 390 }, locale: 'zh-CN' });
await context.addInitScript(meter);
const errors = [];
async function start(prefs) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((p) => localStorage.setItem('guandan.prefs', JSON.stringify(p)), { flat: true, sound: 0, voice: 0, ...prefs });
  await page.goto(address);
  await page.waitForSelector('.home, .front');
  await page.waitForFunction(() => !document.querySelector('#veil:not(.gone)'));
  return page;
}
const choose = (page, name) => page.getByRole('radiogroup', { name: '背景音乐' }).getByRole('radio', { name }).click();
const must = (ok, what) => { if (!ok) throw new Error(what); console.log(`ok  ${what}`); };

let page = await start({ music: 0 });
await page.getByLabel('设置').first().click();
await choose(page, '正常');
const normal = await loud(page, 9);
must(normal > -45, `music alone, switched on in the settings: ${normal} dB`);
await choose(page, '轻');
await page.waitForTimeout(3000);
const low = await loud(page, 8);
must(low < normal - 5 && low > -60, `low: ${low} dB`);
await choose(page, '关');
await page.waitForTimeout(3500);
const off = await loud(page, 2);
must(off < -80, `off: ${off} dB`);
await choose(page, '正常');
const again = await loud(page, 9);
must(again > -45, `and on again: ${again} dB`);
await page.close();

for (const [was, now] of [[true, 0.8], [false, 0]]) {
  page = await start({ music: was });
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.prefs')).music);
  must(kept === now, `music: ${was} of an older version is now ${kept}`);
  if (was) {
    await page.mouse.click(5, 5);
    const first = await loud(page, 9);
    must(first > -45, `and heard from the first touch on: ${first} dB`);
  }
  await page.close();
}
if (errors.length) throw new Error(errors.join('\n'));
done('the music by itself');
await b.close();
