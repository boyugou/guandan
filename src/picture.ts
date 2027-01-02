// How the scenic table is drawn: what one may choose for it, what a name such as 省电 stands for, and how many pixels a
// machine can afford. Nothing here touches the page, so that all of it can be tried with a clock that is not real.

export interface Picture {
  /** Pictures a second at the most; 0: as many as the screen shows. */
  rate: number;
  /** Share of the pixels of the screen; 0: as many as the machine can draw in time. */
  sharp: number;
  /** That share is the most, and fewer are drawn where 自动 would draw fewer. Only a name says so, not one's own choice. */
  gives?: true;
  /** Fewer pictures while nothing but a little breathing is to be seen. */
  rest: boolean;
  shadow: boolean;
  /** Edges without steps. Only a new canvas can have them or not. */
  smooth: boolean;
  /** What moves by itself behind and around the table. */
  life: boolean;
  /** What a bomb throws up, its flash, and the dark before it. */
  effects: boolean;
  /** The camera trembles, leans in and sways. */
  shake: boolean;
}
/** What is kept of the choice: a name, or `own` where one thing or another was changed. */
export type Drive = 'auto' | 'save' | 'full' | 'own';
const AUTO: Picture = { rate: 0, sharp: 0, rest: true, shadow: true, smooth: true, life: true, effects: true, shake: true };
export const PRESETS: Record<Exclude<Drive, 'own'>, Picture> = {
  auto: AUTO,
  save: { ...AUTO, rate: 30, sharp: 0.5, gives: true },
  full: { ...AUTO, sharp: 1, rest: false },
};
export const RATES = [30, 60, 90, 120];
export const SHARES = [0.5, 0.75, 1];

/** Whatever was kept, also by a newer or an older version, as a picture that can be drawn. */
export function clean(own: Partial<Picture> | null | undefined): Picture {
  const out = { ...AUTO };
  if (!own || typeof own !== 'object') return out;
  if (RATES.includes(own.rate!)) out.rate = own.rate!;
  if (SHARES.includes(own.sharp!)) out.sharp = own.sharp!;
  for (const k of ['rest', 'shadow', 'smooth', 'life', 'effects', 'shake'] as const) if (typeof own[k] === 'boolean') out[k] = own[k];
  return out;
}
export const pictureOf = ({ drive, own }: { drive: Drive; own?: Partial<Picture> | null }): Picture => (drive === 'own' ? clean(own) : PRESETS[drive] ?? AUTO);
/** One thing is changed: it is one's own picture then, unless there is a name for just that. */
export function changed(now: { drive: Drive; own?: Partial<Picture> | null }, by: Partial<Picture>): { drive: Drive; own?: Picture } {
  const own = { ...pictureOf(now), ...by };
  delete own.gives;
  const name = (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).find((k) => (Object.keys(AUTO) as (keyof Picture)[]).every((x) => PRESETS[k][x] === own[x]));
  return name ? { drive: name } : { drive: 'own', own };
}

const most = (x: number, w: number, h: number, pixels: number) => Math.min(x, Math.sqrt(pixels / (w * h)));
/** What 自动 draws on a machine that keeps up: a phone at arm's length shows no more than that. */
const automatic = (w: number, h: number, dpr: number) => most(Math.min(dpr, w * h > 700_000 ? 2 : 2.5), w, h, 6.5e6);
const fixed = (sharp: number, w: number, h: number, dpr: number) => most(Math.min(dpr, 3), w, h, 15e6) * Math.sqrt(sharp);
/** Pixels of the picture for each of the page. `afford` is what `Pace` has found out. */
export function ratio({ sharp, gives }: Picture, w: number, h: number, dpr: number, afford: number): number {
  const able = automatic(w, h, dpr) * afford;
  return Math.max(0.6, !sharp ? able : gives ? Math.min(able, fixed(sharp, w, h, dpr)) : fixed(sharp, w, h, dpr));
}
/** The most that `Pace` may find out for it: the side of its share, as a part of what 自动 draws at the most. */
export const shareOf = ({ sharp, gives }: Picture, w: number, h: number, dpr: number) => (sharp && gives ? Math.min(1, fixed(sharp, w, h, dpr) / automatic(w, h, dpr)) : 1);

/** What `Pace` has found out, as the device keeps it: for a picture of so many pixels, in this version, at this time. */
export interface Found { sharp: number; pixels: number; version: string; at: number }
export const pixelsOf = (w: number, h: number, dpr: number) => Math.round(w * h * automatic(w, h, dpr) ** 2);
const DAY = 86_400_000;
/** What to begin with. Another version or another picture may need more or less; after a day it is tried one step higher. */
export function recall(kept: Partial<Found> | null | undefined, pixels: number, version: string, now: number): number {
  const { sharp, at } = kept ?? {};
  if (typeof sharp !== 'number' || typeof at !== 'number' || !(sharp >= LEAST && sharp < 1) || kept!.version !== version || !(Math.abs(kept!.pixels! / pixels - 1) < 0.1)) return 1;
  // a clock that was set back says nothing about the time
  return now - at < DAY && now >= at ? sharp : Math.min(1, sharp / 0.8);
}

/** Times between two turns of the screen, in seconds: how long one of them takes. What was late is left out. */
export const tickOf = (gaps: number[]) => gaps.slice().sort((a, b) => a - b)[gaps.length >> 2];
const SCREENS = [30, 48, 50, 60, 72, 75, 80, 90, 100, 120, 144, 165, 180, 240, 360];
/** Turns a second as the maker of the screen gives them. */
export const screenOf = (gaps: number[]) => {
  const hz = 1 / tickOf(gaps);
  const near = SCREENS.find((x) => Math.abs(hz / x - 1) < 0.04);
  return near ?? Math.round(hz);
};
/** What a screen really shows of a limit: every picture stays for as many of its turns as the one before. */
export const shownAt = (rate: number, screen: number) => screen / Math.ceil(screen / rate - 0.05);
/** The limits that make a difference on this screen. */
export const ratesFor = (screen: number) => RATES.filter((r, i) => r < screen * 0.97 && !RATES.slice(0, i).some((q) => Math.abs(shownAt(q, screen) - shownAt(r, screen)) < 1));
/** Whether it is too early for the next picture. The screen is never quite on time, but one of its turns is not two. */
export const early = (gone: number, gap: number, tick: number) => gone > 0 && gone < gap - Math.min(0.006, tick / 4);

/** Fewer pixels than this, as a share of the side, and one would rather have fewer pictures. */
const LEAST = 0.55;
/**
 * A slower machine gets fewer pixels rather than fewer pictures: less is tried when they come late, kept only if that
 * helps, and more is tried again after a while. 60 a second are enough, also on a screen that could show 120.
 */
export class Pace {
  /** Part of the full side of the picture. */
  sharp = 1;
  /** The most of it, see `shareOf`. */
  private share = 1;
  /** What was found without a limit to the pictures, that is by 自动. */
  known = 1;
  /** How often that was concluded. */
  times = 0;
  /** On a fast screen that is missed now and then, 60 even pictures are calmer than sometimes 120 and sometimes 60. */
  even = false;
  private slow = 0;
  private seen = 0;
  /** Another size is being tried. */
  private trial: { from: number; slow: number; gaps: number[] } | null = null;
  private retry = { down: 0, up: 20, wait: 20, rest: 90, even: 0 };
  private quiet = 0;

  /** For so long nothing is concluded: shaders are made, a place comes, the page has just been turned. */
  settle(clock: number, seconds = 2) {
    this.quiet = Math.max(this.quiet, clock + seconds);
    if (this.trial) this.sharp = this.trial.from;
    this.trial = null;
    this.slow = this.seen = 0;
  }
  reset() {
    Object.assign(this, new Pace());
  }
  /** Another choice: it begins with what this machine was found to need. */
  again() {
    const { known, times, share } = this;
    Object.assign(this, new Pace(), { known, times, share, sharp: known });
  }
  /** What this device was found to need the last time. */
  begin(known: number) {
    this.known = known;
    this.sharp = Math.min(known, this.share);
  }
  /** No more than this part, from now on. */
  hold(share: number) {
    this.share = share;
    this.sharp = Math.min(this.sharp, share);
  }
  /** A picture came `gone` seconds after the one before, both at full speed. True if the size is another one now. */
  step(gone: number, clock: number, tick: number, rate = 0): boolean {
    if (clock < this.quiet) return false;
    const auto = Math.max(1 / 60, tick);
    const goal = Math.max(auto, rate ? 1 / shownAt(rate, 1 / tick) : 0);
    // with fewer pictures each may have more pixels than 自动 was left with, but not more in a second
    const top = Math.min(this.share, rate ? this.known * Math.sqrt(goal / auto) : 1);
    this.slow = this.seen++ ? this.slow * 0.97 + Math.min(gone, 0.1) * 0.03 : gone;
    const was = this.sharp;
    const t = this.trial;
    if (t) {
      t.gaps.push(gone);
      if (t.gaps.length < 45) return false;
      // the first is the one in which the canvas was made anew; and one that stuck says nothing about the size
      const all = t.gaps.slice(1).sort((a, b) => a - b).slice(0, -4);
      const now = all.reduce((a, x) => a + x, 0) / all.length;
      this.trial = null;
      this.slow = now;
      if (was < t.from) {
        // A phone that saves power draws half the pictures whatever there is to draw: then better all the pixels.
        if (now > t.slow * 0.85) {
          this.sharp = t.from;
          this.retry.down = clock + this.retry.rest;
          this.retry.rest = Math.min(600, this.retry.rest * 2);
        }
        this.retry.up = clock + this.retry.wait;
      } else if (now > goal * 1.26) {
        this.sharp = t.from;
        this.retry.wait = Math.min(600, this.retry.wait * 2);
        this.retry.up = clock + this.retry.wait;
      }
      if (!rate) this.known = this.sharp, this.times++;
      return this.sharp !== was;
    }
    if (this.even && clock > this.retry.even) this.even = false, (this.seen = 1), (this.slow = tick);
    else if (!this.even && !rate && tick < 0.0125 && this.seen > 120 && this.slow > tick * 1.3) this.even = true, (this.retry.even = clock + 120);
    if (this.seen < 45) return false;
    if (this.slow > goal * 1.38 && was > LEAST && clock > this.retry.down) this.attempt(Math.max(LEAST, was * 0.72));
    else if (this.slow < goal * 1.11 && was < top && clock > this.retry.up) this.attempt(Math.min(top, was / 0.8));
    return this.sharp !== was;
  }
  private attempt(sharp: number) {
    this.trial = { from: this.sharp, slow: this.slow, gaps: [] };
    this.sharp = sharp;
  }
}
