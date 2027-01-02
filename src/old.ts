// What the oldest browsers that the program is built for (vite.config.ts) do not know yet. It runs before everything else.

// Chrome 90 and 91, and the WebView of an Android device that was not updated since: without this no card is ever shown
for (const { prototype } of [Array, String, Object.getPrototypeOf(Uint8Array)] as { prototype: { length: number; [i: number]: unknown } }[])
  if (!('at' in prototype))
    Object.defineProperty(prototype, 'at', {
      configurable: true, writable: true,
      value(this: typeof prototype, i: number) { return this[(i = Math.trunc(i) || 0) < 0 ? this.length + i : i]; },
    });
