import { prefs } from './state';

/** Whether this device can be felt: no iPhone in a browser, and computers only say that they can. */
export const canBuzz = typeof navigator !== 'undefined' && !!navigator.vibrate && matchMedia('(pointer: coarse)').matches;
/** A page that nobody has touched yet, as after a reload, is refused it by the browser. */
export const buzz = (how: number | number[]) => void (canBuzz && prefs.peek().buzz && navigator.userActivation?.hasBeenActive !== false && navigator.vibrate(how));
