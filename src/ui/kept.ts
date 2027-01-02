// The matches that were put away. One with friends and one alone are kept side by side: a few rounds against robots on
// the way home must not cost the match with friends. Of each kind there is one, the last.
import type { Saved } from '../table/table';

/** A match as it is kept: besides what the table says, when it was played, and the room on the web, if it was open to friends. `lan`: in the app, whether its room on the local network was open. */
export interface Kept extends Saved { at?: number; friends?: boolean; room?: unknown; lan?: boolean; /** it was played in a friend's room: what is public of its key */ lent?: string }
/** The one that was played last, and the other one. */
export type Both = [Kept | null, Kept | null];

/** An older version said it only by who sits there. */
export const withFriends = (m: Kept) => m.friends ?? m.chairs.some((c) => c.person && !c.person.host);
/** Two notes of one room need not be written alike; its secret is the same. */
const secret = (room: unknown) => (room as JsonWebKey | null)?.d;
/** The room is closed, `to` null: no match opens it by itself. Or it has another link, and the matches played there go on behind that one. */
export const moved = (both: Both, room: unknown, to: unknown) => both.map((m) => (m?.room && secret(m.room) === secret(room) ? { ...m, room: to } : m)) as Both;
/** Puts a match away. `same`: it was the last one already, and has gone on; null when it is over. */
export function keep([last, other]: Both, m: Kept | null, same: boolean): Both {
  if (!m) return same ? [null, other] : [last, other];
  if (same) return [m, other];
  return [m, [last, other].find((x) => x && withFriends(x) !== withFriends(m)) ?? null];
}
/** Which ones are not kept any more once another match begins at a new table, with friends or alone. */
export const loses = (both: Both, friends: boolean): Kept[] => {
  const after = keep(both, { friends } as Kept, false);
  return both.filter((m) => m !== null && !after.includes(m)) as Kept[];
};
