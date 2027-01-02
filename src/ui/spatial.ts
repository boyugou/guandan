// A projection of the current seat, never a second source of moves or rules.
import { useEffect } from 'preact/hooks';
import { Phase, type Move } from '../engine/engine';
import { lang } from '../lang';
import type { Scene } from '../table/protocol';
import { cardOf } from './arrange';
import { chosen, clear, columns, resort, touch } from './hand';
import { prefs, sheet, session } from './state';
import { fullName } from './words';

declare global {
  interface Window {
    guandanTable?: (json: string) => void;
    guandanInput?: (revision: number, action: string, id: number) => void;
  }
}

interface Controls {
  acting: boolean;
  giving: boolean;
  auto: boolean;
  readings: Move[];
  asking: { value: Move[] | null };
  note: { value: string | null };
  playChosen(): void;
  pass(): void;
  hint(): void;
  send(move: Move): void;
}

let revision = 0;

export function useSpatialTable(scene: Scene, turn: Controls) {
  const publish = window.guandanTable;
  const look = scene.look!;
  // In double tribute this seat can hold an extra card while the other recipient returns first.
  const tribute = look.phase === Phase.Return && !look.tribute.some(g => g.back && g.from === look.me)
    ? look.tribute.find(g => !g.back && g.to === look.me) : undefined;
  const give = turn.giving ? look.give : undefined;
  // The native table has four seats and two copies of each card. Six stays on the simple table.
  const active = publish && scene.seats.length === 4 && !scene.settings.clock && !turn.auto && !sheet.value &&
    session.value?.link.state.value === 'open' && (!session.value.practice || session.value.practice.kind === 'again') && look.phase <= Phase.Play;
  const state = active && JSON.stringify({
    english: lang.value === 'en', level: look.level, levels: look.levels,
    me: look.me, current: look.current, names: scene.seats.map(s => s.name), faces: scene.seats.map(s => s.face),
    counts: look.left, finished: look.finished, lead: look.lastPlayer, last: look.last?.cards ?? [],
    trick: look.last ? fullName(look.last, look.level) : '',
    hand: columns.value.flatMap(c => c.ids), selected: [...chosen.value],
    canPass: turn.acting && !turn.giving && !!look.last,
    canHint: turn.acting && !turn.giving && look.can !== false,
    canPlay: turn.acting && !!turn.readings.length, giving: turn.giving, give, tribute,
    choices: turn.asking.value?.map(m => fullName(m, look.level)) ?? [],
    note: turn.note.value, byRank: prefs.value.arrange === 'rank',
  });
  useEffect(() => {
    if (!publish) return;
    if (!state) {
      publish('');
      return;
    }
    const id = ++revision;
    const link = session.peek()?.link;
    window.guandanInput = (rev, action, card) => {
      if (rev !== id || !link || link !== session.peek()?.link || link.state.peek() !== 'open' ||
          link.scene.peek()?.turn !== scene.turn || sheet.peek()) return;
      switch (action) {
        case 'card':
          if (!tribute || give?.includes(cardOf(card))) touch(card, turn.giving);
          break;
        case 'cancel': turn.asking.value = null; break;
        case 'clear': return clear();
        case 'sort': return resort();
        case 'hint': if (!turn.giving) turn.hint(); break;
        case 'pass': return turn.pass();
        case 'play': return turn.playChosen();
        case 'choice': {
          const move = turn.asking.value?.[card];
          if (move && turn.acting) turn.send(move);
          break;
        }
      }
    };
    publish(JSON.stringify({ revision: id, ...JSON.parse(state) }));
    return () => { delete window.guandanInput; };
  }, [state, scene]);
  useEffect(() => () => publish?.(''), []);
}
