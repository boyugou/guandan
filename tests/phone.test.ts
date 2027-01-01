import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const at = (f: string) => new URL(`../src/assets/${f}`, import.meta.url);

test('the smaller pictures for phones are made from the ones there are now', () => {
  for (const [name, hash] of Object.entries(JSON.parse(readFileSync(at('phone/from.json'), 'utf8'))))
    expect(createHash('sha256').update(readFileSync(at(`world/${name}`))).digest('hex'), `${name} has changed: see art/phone.py`).toBe(hash);
});
