// What can be said with two taps. Over the line goes a number, and the number stands for what is meant: docs/phrases.md.
// No language translates another one's line. Each says it as friends there would, and everybody reads and hears their own.

/** A number never gets another meaning and is never taken away: older pages still send it. New ones come at the end. */
export const COUNT = 37;
/** So many a page knows that does not say how many. */
export const FIRST_COUNT = 12;
/** Numbers on the line below this are faces, the phrases come after them. */
export const FIRST = 8;

export interface Phrases {
  /** One for each number, also for those that this language does not offer: somebody else may send it. */
  says: Record<number, string>;
  /** What one can choose, by groups in the order of `GROUPS` in src/ui/talk.tsx, the most used first. */
  offers: number[][];
}
/** In one group, and characters in one line: as much as fits at 568 × 320. */
export const MOST = { group: 8, zh: 10, other: 24 };
