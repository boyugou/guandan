import { prefs } from './state';

/** Whether this device can be felt: no iPhone in a browser, and computers only say that they can. */
export const canBuzz = typeof navigator !== 'undefined' && !!navigator.vibrate && matchMedia('(pointer: coarse)').matches;
export const buzz = (how: number | number[]) => void (canBuzz && prefs.peek().buzz && navigator.vibrate(how));
