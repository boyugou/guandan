// What one's own egg looks like. The egg stands on the table, or as a picture where there is no real place, and beside
// it is everything there is to choose: the eight players, or an egg of one's own, put together from parts.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { play, say } from '../audio';
import { each, t } from '../lang';
import { change, COLLECTIONS, COMPOSE, LAST, lookOf, outfit, put as putOn, SETS, setOf, surprise, tidy, VOICE, type Dressed, type Slot } from '../looks';
import { NAMES } from '../table/table';
import { Avatar, Button, Icon, IconButton, Portrait } from './kit';
import { live } from './live';
import { dressing, naming, prefs, session, sheet, wear } from './state';
import './wardrobe.css';

/** What the eight are, by their faces. */
export const KINDS = () => [t('茶叶蛋'), t('咸鸭蛋'), t('鹌鹑蛋'), t('红蛋'), t('白煮蛋'), t('土鸡蛋'), t('松花蛋'), t('青花蛋')];
/** What there is for each place, by its number; the first is nothing at all. */
const WORDS: Record<Slot, string[]> = each(() => ({
  s: [...KINDS(), t('卤蛋'), t('冰裂纹'), t('景泰蓝'), t('紫砂'), t('脸谱'), t('翡翠'), t('金鳞'), t('锦鲤'), t('山楂'), t('蓝釉描金'), t('剪纸')],
  h: [t('不戴'), t('瓜皮帽'), t('斗笠'), t('小苗'), t('发髻'), t('报纸帽'), t('绒线帽'), t('泥壳'), t('瓷盖'), t('虎头帽'), t('厨师帽'), t('荷叶'), t('西瓜皮'), t('棉帽'), t('小蒸笼'), t('花环'), t('小鸡'), t('狮头'), t('鱼灯'), t('糖葫芦'), t('金橘树')],
  b: [t('无底座'), t('乌木座'), t('草绳圈'), t('鸟窝'), t('漆座'), t('瓷杯'), t('树桩'), t('泥座'), t('红木座'), t('蒸笼'), t('月饼'), t('元宝'), t('莲花'), t('竹筒'), t('锦垫'), t('米饭'), t('铜钱'), t('大鼓'), t('浪花'), t('草把'), t('糖果盒')],
  g: [t('不戴'), t('金丝镜'), t('玳瑁镜')],
  f: ['', t('白眉'), t('草眉'), t('剑眉'), t('白胡子'), t('腮红')],
  n: ['', t('黄围巾'), t('长命锁'), t('铃铛'), t('珠串'), t('领结'), t('红围巾'), t('毛领'), t('中国结')],
  e: ['', t('铅笔'), t('牡丹'), t('毛笔'), t('小葱'), t('糖葫芦'), t('红灯笼')],
}));
/** The collections by their names, and their outfits. */
const LATER = each(() => ({ newyear: { title: t('新年'), looks: [t('舞狮'), t('鱼灯'), t('糖葫芦'), t('金橘'), t('年画娃娃')] } }));
const TABS = ['sets', 's', 'h', 'b', 'small', 'voice'] as const;
type Tab = (typeof TABS)[number];
const TITLES: Record<Tab, string> = each(() => ({ sets: t('整套'), s: t('蛋壳'), h: t('头饰'), b: t('底座'), small: t('饰品'), voice: t('嗓音') }));
const SMALL: Slot[] = ['g', 'f', 'n', 'e'];
/** What is heard of a voice before it is chosen: how somebody greets the table. */
const SAMPLE = 'say0';

/** The panel was called from the settings, and goes back there. */
let from: typeof sheet.value = null;
export function dress() {
  from = sheet.value;
  sheet.value = null;
  dressing.value = true;
}
const done = () => {
  dressing.value = false;
  sheet.value = from;
  from = null;
};

const own = (who: Dressed, name: string) => ({ ...who, kind: 'person', id: '', name, here: true, host: false, auto: false, place: 0, loud: true }) as const;
const mine = (): Dressed => (COMPOSE ? { face: prefs.value.face, look: prefs.value.look } : { face: prefs.value.face });

/** One's own egg as a button. */
export const OwnEgg = () => (
  <button type="button" class="own-egg" aria-label={t('更换形象')} onClick={() => (play('tap'), dress())}>
    <Avatar who={own(mine(), prefs.value.name)} />
    <i aria-hidden="true">{t('换')}</i>
  </button>
);

/** For the keys: from one choice to the next, as in every group of radio buttons. */
function steer(e: KeyboardEvent) {
  const to = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (!to) return;
  e.preventDefault();
  const all = [...(e.currentTarget as Element).querySelectorAll<HTMLElement>('[role=radio],[role=tab]')];
  const next = all[(all.indexOf(document.activeElement as HTMLElement) + to + all.length) % all.length];
  next?.focus();
  next?.click();
}

interface Choice { key: string; word: string; on: boolean; who?: Dressed; pick: () => void }
/** Things of which one is taken, each shown on an egg that wears it. */
const Rack = ({ label, all }: { label: string; all: Choice[] }) => {
  const any = all.some((c) => c.on);
  return (
    <div class="rack" role="radiogroup" aria-label={label} onKeyDown={steer}>
      {all.map((c, i) => (
        <button type="button" role="radio" key={c.key} data-part={c.key} aria-checked={c.on} tabIndex={c.on || (!any && !i) ? 0 : -1} class={c.on ? 'on' : ''} onClick={c.pick}>
          <span class="doll" aria-hidden="true"><Portrait who={c.who!} /></span><span>{c.word}</span>
        </button>
      ))}
    </div>
  );
};

export function Wardrobe() {
  const me = mine();
  const look = lookOf(me), o = outfit(me);
  const stage = live.value;
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // who has put an egg together goes on with that
  const [tab, setTab] = useState<Tab>(me.look && setOf(me) < 0 ? 'h' : 'sets');
  useLayoutEffect(() => {
    box.current?.querySelector<HTMLElement>('.body [aria-checked=true]')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopImmediatePropagation(), done());
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  useEffect(() => {
    // what one wears is in sight
    const on = body.current!.querySelector<HTMLElement>('[aria-checked=true]');
    body.current!.scrollTop = on ? Math.max(0, on.offsetTop - body.current!.offsetTop - body.current!.clientHeight * 0.3) : 0;
  }, [tab]);
  useEffect(() => {
    if (!stage) return;
    stage.touches = { egg: () => play('hop') };
    return () => void (stage.touches = {});
  }, [stage]);
  const put = (to: Dressed) => {
    if (lookOf(to) === look && to.face === me.face) return;
    play(stage ? 'hop' : 'tap');
    wear(to);
  };
  const choice = (slot: Slot, n: number): Choice => {
    const who = change(me, slot, n);
    return { key: slot + n, word: WORDS[slot][n], on: o[slot] === n, who, pick: () => put(who) };
  };
  const all = (slot: Slot, first: number, last: number) => Array.from({ length: last + 1 - first }, (_, i) => choice(slot, i + first));
  /** What was there from the beginning, and then what came with each collection. */
  const shelves = (slots: Slot[], first: number) => {
    const early = (slot: Slot) => Math.min(LAST[slot] + 1, ...COLLECTIONS.flatMap((c) => c.parts[slot]?.[0] ?? [])) - 1;
    return [
      { id: 'first', title: '', all: slots.flatMap((slot) => all(slot, first, early(slot))) },
      ...COLLECTIONS.map(({ id, parts }) => ({ id, title: LATER[id].title, all: slots.flatMap((slot) => (parts[slot] ? all(slot, ...parts[slot]) : [])) })),
    ].filter((x) => x.all.length);
  };
  const sets = [
    { id: 'first', title: '', all: SETS.map((_, face): Choice => ({ key: `set${face}`, word: KINDS()[face], on: setOf(me) === face, who: { face }, pick: () => put({ face }) })) },
    ...(COMPOSE ? COLLECTIONS : []).map(({ id, looks }) => ({ id, title: LATER[id].title, all: looks.map((l, i): Choice => ({ key: id + i, word: LATER[id].looks[i], on: l === look, who: putOn(me, l), pick: () => put(putOn(me, l)) })) })),
  ];
  return (
    <main class={`wardrobe ${stage === false ? 'plain' : ''}`}>
      {stage === false && <div class="mirror" key={look}><Avatar who={own(me, prefs.value.name)} /></div>}
      {session.value && <button type="button" class="self-tag" onClick={() => (naming.value = true)}><b>{prefs.value.name || t('输入名字')}</b><Icon name="pen" /></button>}
      <section class="sheet" role="dialog" aria-label={t('更换形象')} ref={box}>
        <header>
          {!COMPOSE ? <h2>{t('更换形象')}</h2> : <div class="tabs" role="tablist" aria-label={t('更换形象')} onKeyDown={steer}>
            {TABS.map((id) => <button type="button" role="tab" key={id} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => tab !== id && (play('tap'), setTab(id))}>{TITLES[id]}</button>)}
          </div>}
          <IconButton name="close" label={t('关闭')} onClick={done} />
        </header>
        <div class="body" role={COMPOSE ? 'tabpanel' : undefined} aria-label={TITLES[tab]} ref={body}>
          {(tab === 'sets' ? sets : tab === 's' || tab === 'h' || tab === 'b' ? shelves([tab], 0) : tab === 'small' ? shelves(SMALL, 1) : []).map((shelf) => (
            <section key={tab + shelf.id}>
              {shelf.title && <h3>{shelf.title}</h3>}
              {tab !== 'small' ? <Rack label={shelf.title || TITLES[tab]} all={shelf.all} /> : (
                // everything in one row after another; what one wears is taken off by another tap
                <div class="rack near" role="group" aria-label={shelf.title || TITLES.small}>
                  {shelf.all.map((c) => {
                    const off = change(me, c.key[0] as Slot, 0);
                    return (
                      <button type="button" key={c.key} data-part={c.key} aria-pressed={c.on} class={c.on ? 'on' : ''} onClick={() => (c.on ? put(off) : c.pick())}>
                        <span class="doll" aria-hidden="true"><Portrait who={c.who!} /></span><span>{c.word}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
          {tab === 'voice' && (
            <div class="voices" role="radiogroup" aria-label={TITLES.voice} onKeyDown={steer}>
              {NAMES.map((name, face) => (
                <button type="button" role="radio" key={face} data-part={`voice${face}`} aria-checked={me.face === face} tabIndex={me.face === face ? 0 : -1} class={me.face === face ? 'on' : ''}
                  onClick={() => (wear(tidy({ face, look })), say(face, SAMPLE, { urgent: true }))}>
                  <Icon name="sound" /><b>{t(name)}</b>{VOICE[o.s] === face && <small>{t('默认')}</small>}
                </button>
              ))}
            </div>
          )}
        </div>
        <footer>
          {COMPOSE && <Button onClick={() => put(surprise())}>{t('随机搭配')}</Button>}
          <Button kind="main" onClick={done}>{t('完成')}</Button>
        </footer>
      </section>
    </main>
  );
}
