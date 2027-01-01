// A page that is kept open, or comes out of a cache, may ask for a file that is gone because the site has a new version.

declare global {
  interface Window {
    /** From index.html, where it is there before the program. */
    guandanBoot?: { renew(): Promise<boolean>; came(): Promise<boolean> };
  }
}

/**
 * Sees to it that one finds oneself in the same place after the page has been loaded anew. Returns how to take that back,
 * if it is not loaded anew after all; null if something would be lost.
 */
export const before: { leaving: () => (() => void) | null } = { leaving: () => () => {} };

let going: Promise<boolean> | null = null;
/** Something did not come. True if the page is being loaded anew for a new version, and there is nothing left to do. */
export const renewed = (): Promise<boolean> => (going ??= (async () => {
  const back = window.guandanBoot && before.leaving();
  if (back && (await window.guandanBoot!.renew())) return true;
  back?.();
  going = null;
  return false;
})());
