// A phone is sent smaller pictures: art/phone.py makes them.

/** By the screen and not by the window, so that nothing one does with the window changes it, nor what is kept for times without a connection. */
export const PHONE = Math.min(screen.width, screen.height) < 500;

const small = import.meta.env.MODE === 'single' ? {} : import.meta.glob<string>('../assets/phone/*.{webp,glb}', { eager: true, query: '?url', import: 'default' });
/** The apps and the single file have the large ones only, and so have those who are guests of an app, over plain http. */
export const SMALLER = PHONE && import.meta.env.MODE !== 'single' && !window.guandanApp && isSecureContext;

/**
 * Loads the file in the size for this screen. Should that not come, the other will do: a screen can change after all, as on
 * a phone that folds, and then only the other one is kept there.
 */
export async function sized<T>(name: string, large: string, load: (url: string) => Promise<T>): Promise<T> {
  const other = small[`../assets/phone/${name.replace('.', '-phone.')}`];
  if (!other) return load(large);
  const [first, second] = SMALLER ? [other, large] : [large, other];
  return load(first).catch(() => load(second));
}
