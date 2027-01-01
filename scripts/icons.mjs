// Makes all icons and the ground of the Mac's disk image from art/icon-1024.png. Run it after changing that:
//
//   node scripts/icons.mjs [another picture]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const art = readFileSync(process.argv[2] ?? join(root, 'art/icon-1024.png'));
const save = (path, bytes) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), bytes);
  console.log(`${path}  ${(bytes.length / 1024).toFixed(1)} KB`);
};
save('apple/App/AppIcon.icon/Assets/icon.png', art);

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
/** Lays pictures over one another, each [bytes, the part of the width it takes]. `round` is the radius of the corners. */
const draw = async (size, { round = 0, type = 'png', quality = 1, layers = [[art, 1]] } = {}) => {
  const url = await page.evaluate(async ([layers, size, round, type, quality]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.beginPath();
    c.roundRect(0, 0, size, size, size * round);
    c.clip();
    for (const [src, part] of layers) {
      const image = Object.assign(new Image(), { src });
      await image.decode();
      c.drawImage(image, (size * (1 - part)) / 2, (size * (1 - part)) / 2, size * part, size * part);
    }
    return canvas.toDataURL(type, quality);
  }, [layers.map(([bytes, part]) => [`data:image/png;base64,${bytes.toString('base64')}`, part]), size, round, `image/${type}`, quality]);
  return Buffer.from(url.split(',')[1], 'base64');
};

save('public/icon-512.png', await draw(512, { round: 0.22 }));
save('public/icon-192.png', await draw(192, { round: 0.22 }));
save('public/apple-touch-icon.png', await draw(180));
// Phones may cut a masked icon down to the circle in the middle that is 80 % wide, so what stands in front is made smaller.
const [fore, back] = ['fore', 'back'].map((n) => join(root, `art/icon-${n}.png`));
save('public/maskable-512.png', await draw(512, existsSync(fore) && existsSync(back) ? { layers: [[readFileSync(back), 1], [readFileSync(fore), 0.84]] } : {}));
// The one file the page asks for each time, so it is small.
const small = (await draw(96, { round: 0.22, type: 'webp', quality: 0.86 })).toString('base64');
save('public/favicon.svg', Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><image width="96" height="96" href="data:image/webp;base64,${small}"/></svg>\n`));

// The window that the downloaded app comes in, in twice its points: card stock, on which the Finder writes its names.
await page.setViewportSize({ width: 1280, height: 856 });
await page.setContent(`<style>*{margin:0}body{background:#f8f3e6}svg{display:block}</style><svg width="1280" height="856" viewBox="0 0 640 428">
  <rect x="14.5" y="14.5" width="611" height="399" rx="10" fill="none" stroke="#1d1a17" stroke-opacity=".28"/>
  <path d="M284 176h70m-18-18 18 18-18 18" fill="none" stroke="#c8321f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="320" y="338" text-anchor="middle" fill="#1d1a17" font-size="18" font-family="Songti SC" font-weight="700">把掼蛋拖到“应用程序”里</text></svg>`);
save('apple/disk.jpg', await page.screenshot({ type: 'jpeg', quality: 90 }));
await browser.close();
