// What a seat and the table say to each other. The same words whether the table is in this page or on another device.

import type { Look, Move, Rules, Seat, Start } from '../engine/engine';
import { t, zh } from '../lang';
import type { Given } from './handover';
import type { Round, Story } from './story';

/** What those are called who gave no name: for themselves, whoever opened the room, and a guest. Sent like this, shown by `named`. */
export const ME = zh('我'), HOST = zh('房主'), GUEST = zh('牌友');

/** 1 入门, 2 新手, 3 常客, 4 熟手, 5 老手, 6 高手, 7 大师. */
export type Level = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Sitter =
  | { kind: 'person'; /** the same for the same person, whatever their name */ id: string; name: string; /** they gave none, and are called what `named` says */ nameless?: true; /** whose voice, and who it is for a page that knows no looks */ face: number; /** as in src/looks.ts, where it is not one of the eight */ look?: string; here: boolean; host: boolean; /** a robot plays for them */ auto: boolean; /** the same number for people who sit in the same room */ place: number; /** theirs is the device there that is heard, and the only one with a microphone */ loud: boolean; /** their page is not to be seen: another tab, another app. Not there at all from a table of an older version */ away?: boolean }
  | { kind: 'robot'; level: Level; name: string; face: number }
  /** A chair at a table of six on which nobody sits. `auto`: the match goes on without anybody there, as the host wants it. */
  | { kind: 'empty'; name: ''; face: 0; auto?: boolean };

/** Which played cards may be looked up: all of them, the last trick, or none. */
export interface Evening { matches: number; people: { /** as in `seats` */ id: string; name: string; won: number }[] }
export type Recall = 'all' | 'last' | 'none';
/** What one may be helped with while a round is played. Once it is over, all of it lies open. */
export interface Lookup {
  recall: Recall;
  /** How many of each rank are still out. */
  counter: boolean;
  /** What to play is suggested to whoever asks for it. */
  hint: boolean;
}

export interface Settings extends Lookup {
  rules: Rules;
  /** Seconds for one turn, 0: as long as you like. */
  clock: 0 | 15 | 30 | 60;
  /** People may type messages. */
  chat: boolean;
  /** A misclick may be taken back if all opponents agree. Missing where nobody chose: see `mayUndo`. */
  undo?: boolean;
  /** Chosen while a round is played, and so that it is fair to all: from the next one on. */
  next?: Lookup & { rules?: Rules };
  /** The host has said that the match ends after round `rules.rounds`. This is the length that was chosen before, for when it is taken back. */
  early?: number;
  /** Where the next match begins, if not at the 2. It holds for one match, and is gone once that has begun. */
  start?: Start;
}

/** Everything a page shows, for one seat. */
export interface Scene {
  /** Another one for each match, also when two begin alike. Tables of older versions do not say it. */
  match?: string;
  /** Four or six: everything that depends on the number of people goes by the length of this. */
  seats: Sitter[];
  settings: Settings;
  /** Your seat; null while you have none and only the room can be seen. */
  me: Seat | null;
  host: boolean;
  /** null before the match begins. */
  look: Look | null;
  /** Milliseconds left for this turn when the scene was sent, null without a clock. */
  left: number | null;
  /** Grows with each scene. */
  turn: number;
  /** Who is ready for the next round. */
  ready: Seat[];
  /** The rounds of this match that are over, where the table has seen all of them. */
  rounds?: Round[];
  /** While a person is to play: how long they have been waited for, and how long ago somebody knocked for them in this turn, in ms. */
  waited?: { ms: number; knocks: number[] };
  /** Only once the match is over, and where the table has seen all of it. */
  story?: Story;
  /** Who has won how many of the matches that were played one after another in this room. Once a match is over, from the second on. */
  evening?: Evening;
  /** One's own last play can still be taken back, for so many ms. */
  undo?: number;
  /** Somebody asks to take back what they played. Those in `waits` have not said whether they agree; no answer is a no. */
  plea?: { seat: Seat; waits: Seat[] };
  /** Only to be looked at: nobody is to move. */
  watch?: true;
}

/** With the names of the robots, and of those who gave none, in the language of this device and not of the one that deals. */
export const named = (scene: Scene): Scene => ({
  ...scene,
  ...(scene.evening && { evening: { ...scene.evening, people: scene.evening.people.map((p) => ([ME, HOST, GUEST].includes(p.name) ? { ...p, get name() { return t(p.name); } } : p)) } }),
  seats: scene.seats.map((s) => {
    const { name } = s;
    // as a getter, so that it follows when another language is chosen
    // two of the same name and look are told apart by a number
    const [, word, number] = /^(.*?)( \d)?$/s.exec(name)!;
    if (s.kind === 'empty') return s;
    const nameless = [ME, HOST, GUEST].includes(word);
    return s.kind === 'robot' || nameless ? { ...s, ...(s.kind === 'person' && { nameless: true }), get name() { return t(word) + (number ?? ''); } } as typeof s : s;
  }),
});

/** From a seat to the table. */
export type Ask =
  | { do: 'hello'; v: 1; key: string; name: string; face: number; look?: string; /** At how large a table this page can show its person; missing where it is 4. */ seats?: number; /** How many phrases it knows; missing where it is 12. */ phrases?: number; /** This page can take the room over, and deal in it. */ takes?: true }
  | { do: 'sit'; seat: Seat }
  | { do: 'play'; move: Move; turn: number }
  | { do: 'hint' }
  | { do: 'ready' }
  /** Asks to take back one's last play, or answers somebody who asks. */
  | { do: 'undo' }
  | { do: 'agree'; yes: boolean }
  | { do: 'auto'; on: boolean }
  | { do: 'say'; what: number }
  | { do: 'write'; text: string }
  /** Sits in the same room as the person on that seat, or in none with anybody. With `among` it is said for others too: those
      are in one room and nobody else is in it, one alone is with nobody, and none at all means that everybody is alone. A table
      of an older version reads `with` only. */
  | { do: 'place'; with: Seat | null; among?: Seat[] }
  /** The sound of the room in which that person is comes from their device. One's own is taken by `loud`, which older tables know too. */
  | { do: 'sound'; from: Seat }
  /** From now on the sound of that room comes from this device. */
  | { do: 'loud' }
  /** The page of this person is hidden, or to be seen again. */
  | { do: 'away'; on: boolean }
  /** Knocks for whoever is to play and does not. */
  | { do: 'nudge' }
  /** What a friend answers who is to take the room over: handover.ts. */
  | { do: 'handover'; step: 'yes' | 'no' | 'busy' | 'ready' }
  | { do: 'bye' };

/** From the table to a seat. */
export type Tell =
  | { at: 'scene'; scene: Scene }
  /** For whoever waits for a seat: what everybody at the table sees, and no hand. null when no match goes on. An older page passes it over. */
  | { at: 'watch'; scene: Scene | null }
  | { at: 'hint'; moves: Move[]; turn: number }
  | { at: 'say'; seat: Seat; what: number }
  /** Typed by a person: plain text, never anything else. */
  | { at: 'write'; seat: Seat; text: string }
  /** The person there has knocked for whoever is to play. */
  | { at: 'nudge'; seat: Seat }
  /** Every few seconds: the line is alive. A page cannot see the pings of its socket. */
  | { at: 'here' }
  /** Only to a page that has said that it can take the room over: handover.ts. */
  | { at: 'handover'; step: 'offer' | 'off' | 'go' }
  | { at: 'handover'; step: 'state'; given: Given }
  | { at: 'no'; why: 'full' | 'version' | 'turn' | 'move' | 'slow' | 'closed'; /** with `closed`, what it is: another page of the same person has the seat, the host has removed them from this room and lets them in again or not, or the host has gone and keeps the match for another time. An older page reads the last one as closed */ by?: 'elsewhere' | 'host' | 'later' | 'link'; /** with `link`: the room has another link, with this mark. An older page reads it as closed */ to?: string; /** with `host`, for pages of the version before, which do not take it for granted: they are not let in again */ refused?: boolean };

/**
 * The line to the other devices, which the app or scripts/relay.mjs holds. The page that deals never sees an address;
 * it knows its guests by numbers.
 *
 * The app serves the same web files to every guest over HTTP and carries their WebSocket (path /ws) messages, text
 * frames with one JSON value each, to the page and back.
 */
export interface Lan {
  /** Begins to serve. The links are where guests find the room, the likeliest first. */
  open(): Promise<{ links: string[] }>;
  close(): void;
  send(guest: number, text: string): void;
  /** Ends the connection of one guest. */
  drop(guest: number): void;
  /** The addresses have changed while the room is open. */
  onlinks?: (links: string[]) => void;
  onguest: (guest: number, event: 'open' | 'text' | 'gone', text?: string) => void;
}

declare global {
  interface Window {
    /** Given by the app to its own page: the only one that can open a room. */
    guandanLan?: Lan;
  }
}
