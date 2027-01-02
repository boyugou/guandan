// Settings, the looks, practising and what stands below a result come after the table, all in one file: src/ui/more.ts.
// It is fetched as soon as the table stands, so it is there when somebody wants it. If not, an empty panel opens at once
// and is filled when it has come.
import { signal } from '@preact/signals';
import { h, type ComponentChildren, type ComponentProps, type ComponentType } from 'preact';
import { useEffect } from 'preact/hooks';
import { Phase } from '../engine/engine';
import { renewed } from '../fresh';
import { t } from '../lang';
import { opened } from '../practice/opened';
import { Button, Sheet } from './kit';
import type { Ended, Saved } from '../table/table';
import { refuse } from './lending';
import { dressing, elsewhere, hooks, sheet } from './state';

type More = typeof import('./more');
const more = signal<More | null>(null);
const failed = signal(false);
let coming: Promise<void> | null = null;

/** Quietly: whoever does not wait for it is not told that it did not come. */
export const fetchMore = () => (coming ??= import('./more').then(
  (m) => {
    failed.value = false;
    more.value = m;
    // from now on it is the one of src/practice/session.ts
    for (const [table, saved] of ended.splice(0)) hooks.write!(table, saved);
  },
  (e) => {
    console.warn(e);
    coming = null;
    throw e;
  },
));
async function want() {
  failed.value = false;
  // a page that is older than the site loads the new version, and the match goes on there
  await fetchMore().catch(async () => void ((await renewed()) || (failed.value = true)));
}
/** Once the table stands; and again when there is a connection, if there was none. */
export function fetchSoon() {
  const go = () => void fetchMore().then(
    // and the characters that only those parts and long texts have: src/fonts-more.css
    () => document.fonts.forEach((f) => void f.load().catch(() => {})),
    () => addEventListener('online', go, { once: true }),
  );
  setTimeout(go, 600);
}
// A round that is over before this has come is kept as it ended, and written down then: the table goes on meanwhile.
const ended: [Ended, Saved][] = [];
hooks.write = (table, saved) => {
  const look = table.game!.look(0);
  if (look.phase < Phase.RoundOver) return;
  const sitters = table.sitters();
  ended.push([{ game: { look: () => look }, sitters: () => sitters }, saved]);
  void fetchMore().catch(() => {});
};

function Wait() {
  useEffect(() => void want(), []);
  return failed.value ? <><p role="alert">{t('下载没有完成。请检查网络，然后重试。')}</p><Button onClick={want}>{t('重试')}</Button></> : <i class="wait" />;
}
const Empty = ({ title, onClose }: { title: string; onClose: () => void }) => <Sheet title={title} onClose={onClose} class="fetching"><Wait /></Sheet>;

type Parts = { [K in keyof More as More[K] extends ComponentType<any> | ((p: any) => ComponentChildren) ? K : never]: More[K] };
/** `before`: what stands there until it has come. Nothing, where nobody has asked for it. */
const part = <K extends keyof Parts>(name: K, before: (p: ComponentProps<Parts[K]>) => ComponentChildren = () => null) => (p: ComponentProps<Parts[K]>) => {
  const It = more.value?.[name] as ComponentType<any> | undefined;
  return <>{It ? h(It, p as object) : before(p)}</>;
};

export const Settings = part('Settings', () => <Empty title={t('设置')} onClose={() => (sheet.value = null)} />);
export const PracticeSheet = part('PracticeSheet', () => <Empty title={t('练牌')} onClose={() => (opened.value = false)} />);
export const OnlineNotice = part('OnlineNotice', ({ decide }) => <Empty title={t('网上联机')} onClose={() => decide(false)} />);
export const Wardrobe = part('Wardrobe', () => <Empty title={t('更换形象')} onClose={() => (dressing.value = false)} />);
export const Offered = part('Offered', () => <Empty title={t('正在接管房间')} onClose={refuse} />);
export const Elsewhere = part('Elsewhere', () => <Empty title={t('邀请好友')} onClose={() => (elsewhere.value = null)} />);
export const PracticeLayer = part('PracticeLayer');
export const PracticeTools = part('PracticeTools');
export const Trying = part('Trying');
export const LookBack = part('LookBack');
export const MoveSeats = part('MoveSeats');
export const ShareResult = part('ShareResult');
