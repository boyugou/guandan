// One's own egg as a button, which opens src/ui/wardrobe.tsx.
import { play } from '../audio';
import { t } from '../lang';
import { COMPOSE, type Dressed } from '../looks';
import { Avatar } from './kit';
import { dressing, prefs, sheet } from './state';

/** The panel was called from the settings, and goes back there. */
let from: typeof sheet.value = null;
export function dress() {
  from = sheet.value;
  sheet.value = null;
  dressing.value = true;
}
export const done = () => {
  dressing.value = false;
  sheet.value = from;
  from = null;
};

export const own = (who: Dressed, name: string) => ({ ...who, kind: 'person', id: '', name, here: true, host: false, auto: false, place: 0, loud: true }) as const;
export const mine = (): Dressed => (COMPOSE ? { face: prefs.value.face, look: prefs.value.look } : { face: prefs.value.face });

export const OwnEgg = () => (
  <button type="button" class="own-egg" aria-label={t('更换形象')} onClick={() => (play('tap'), dress())}>
    <Avatar who={own(mine(), prefs.value.name)} />
    <i aria-hidden="true">{t('换')}</i>
  </button>
);
