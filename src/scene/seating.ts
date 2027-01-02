// Who sits where, and where the cards of each lie, for four people and for six. Seats are counted from one's own as the
// turn goes round: 1 is the next at the right, and the last one sits at the left.

export interface Seating {
  n: number;
  /** x and z of each egg at the table. One's own place is before the picture. */
  seats: readonly (readonly [number, number])[];
  /** Where the plays lie, and how they are turned. */
  spots: readonly (readonly [number, number, number])[];
  /** Where the cards stand that each of the others holds. */
  feet: readonly (readonly [number, number])[];
  /** At the end of a round: how far the cards of each lie aside, and at which z. The way to the ace has the near half. */
  shown: readonly (readonly [number, number])[];
  /** How wide the cards of one may lie, in cm between the first and the last. */
  broad: number;
  /** Where others lie beside them: how far a whole row may reach to each side of its middle. */
  tight: number;
  /** Who moves when a round is over: one's own egg sits with the others, and those beside it make room. */
  moved: readonly (readonly [at: number, x: number, z: number, home?: number])[];
  /** Where one's own egg looks on once its cards are gone. */
  watch: readonly [number, number, number];
  /** At the end of a match: the winners before, the others behind. */
  front: readonly (readonly [number, number, number])[];
  back: readonly (readonly [number, number, number])[];
  /** Where beaten cards go. */
  pile: readonly [number, number];
}

const FOUR: Seating = {
  n: 4,
  seats: [[0, 60], [25, -8], [0, -22], [-25, -8]],
  spots: [[0, 2.4, 0], [13.6, -6.4, -0.08], [0, -11.9, 0.02], [-13.6, -6.4, 0.08]],
  feet: [[0, 60], [18, -14], [0, -16.6], [-18, -14]],
  shown: [[-8.5, -11], [0, -9.6], [4.5, -12.5], [0, -9.6]],
  broad: 12.6,
  tight: 6.15,
  moved: [[0, -10.5, -19, 0.2], [2, 1.5, -21]],
  watch: [-12.5, 8.5, 2.2],
  front: [[-6.5, 2, 0.12], [6.5, 2, -0.12]],
  back: [[-19, -11, 0.5], [19, -11, -0.5]],
  pile: [12.5, -18.5],
};

/** Three along the far side and one at each end: the one opposite is of the other side, the partners sit beside it. */
const SIX: Seating = {
  n: 6,
  seats: [[0, 60], [26, -5], [13.5, -21], [0, -23], [-13.5, -21], [-26, -5]],
  spots: [[0, 2.4, 0], [16.5, -3.8, -0.08], [13, -10.9, -0.05], [0, -11.6, 0.02], [-13, -10.9, 0.05], [-16.5, -3.8, 0.08]],
  feet: [[0, 60], [20, -11.5], [12.9, -16.4], [0, -17.9], [-12.9, -16.4], [-20, -11.5]],
  shown: [[0, -4], [0, -4.4], [0, -12.8], [0, -13.2], [0, -12.8], [0, -4.4]],
  broad: 7.4,
  tight: 5.7,
  moved: [[0, -6.6, -22, 0.16], [2, 19.4, -18], [3, 6.6, -22], [4, -19.4, -18]],
  watch: [0, 9, Math.PI],
  front: [[-12, 1.2, 0.2], [0, 3, 0], [12, 1.2, -0.2]],
  back: [[-24, -11, 0.5], [-6.2, -15, 0.15], [24, -11, -0.5]],
  pile: [24.5, -18],
};

export const seating = (n: number): Seating => (n === 6 ? SIX : FOUR);
/** Whether somebody sits at one of the two ends, beside the discs. */
export const atEnd = (at: number, n: number) => at === 1 || at === n - 1;
/** The others of the same side. */
export const mates = (at: number, n: number) => Array.from({ length: n / 2 - 1 }, (_, k) => (at + 2 * (k + 1)) % n);
/** All others at the table. */
export const others = (n: number) => Array.from({ length: n - 1 }, (_, i) => i + 1);
