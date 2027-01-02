// Rounds that were played alone, kept on this device to look back at and to play again.

import { Phase, type Engine, type Kind, type Look, type Move, type Seat } from '../engine/engine';
import type { Level, Settings } from '../table/protocol';
import { bytes, type Ended, type Played, type Table } from '../table/table';

/** What came of a deal: for the team of a seat, in levels, lost ones below zero. */
export interface Outcome { seat: Seat; order: Seat[]; gain: number; /** From which play on it was played again, 0: from the deal. */ from: number; at: number }
/** What the look-back thinks of one play. */
export interface Verdict {
  best: Move;
  /** At a glance, and then, where that was worth trying out, what it cost on average and how uncertain that is. */
  gap: number;
  cost: number;
  error: number;
  sure: boolean;
}
export interface Round extends Played {
  v: 1;
  /** When it was over, or when one stopped to look; by this it is known. */
  at: number;
  seat: Seat;
  settings: Settings;
  chairs: { robot: Level; face: number }[];
  level: number;
  /** null while it is still being played: then nothing may be told about the hands of the others. */
  outcome: Outcome | null;
  /** By the number of the play. */
  verdicts?: Record<number, Verdict>;
  tries?: Outcome[];
}

export const KEEP = 12;
export const moveOf = ([, kind, key, , ...cards]: number[]): Move => ({ kind: kind as Kind, key, cards });

export function outcome(look: Look, seat: Seat, from = 0): Outcome | null {
  const r = look.result;
  return r ? { seat, order: r.order, gain: (seat & 1) === r.team ? r.gain : -r.gain, from, at: Date.now() } : null;
}

/** The round of a table at which one person sits with robots. null if more do, or it was not written down from the deal on. */
export function roundOf(table: Ended, saved = (table as Table).saved()): Round | null {
  const look = table.game!.look(0);
  const seat = saved.chairs.findIndex((c) => c.person) as Seat;
  if (!saved.round?.moves.length || saved.chairs.filter((c) => c.person).length !== 1) return null;
  return {
    v: 1, at: Date.now(), seat, ...saved.round, moves: [...saved.round.moves], settings: saved.settings, level: look.level,
    chairs: table.sitters().map((s, i) => ({ robot: saved.chairs[i].robot, face: s.face })), outcome: look.phase >= Phase.RoundOver ? outcome(look, seat) : null,
  };
}

/** The game before each play, and after the last. null if what was kept does not fit together. */
export function replay(engine: Engine, { start, moves }: Played): Uint8Array[] | null {
  const game = engine.load(bytes(start));
  if (!game) return null;
  try {
    const all = [game.save()];
    for (const m of moves) {
      if (!game.play(m[0] as Seat, moveOf(m))) return null;
      all.push(game.save());
    }
    return all;
  } finally {
    game.close();
  }
}

/** The plays at which the seat had something to decide and did so itself. */
export function decisions(engine: Engine, round: Round, positions: Uint8Array[]): number[] {
  return round.moves.flatMap(([seat, , , robot], i) => {
    if (seat !== round.seat || robot) return [];
    const game = engine.load(positions[i])!;
    const n = game.legal().length;
    game.close();
    return n > 1 ? [i] : [];
  });
}
