// What the whole table has in common: the host decides it, and everybody can read it.

import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { ONLY_FOUR, RULES, type Rules } from '../engine/engine';
import { t } from '../lang';
import type { Lookup, Settings } from '../table/protocol';
import { SETTINGS, wanted } from '../table/settings';
import { play } from '../audio';
import { Button, Choice, Group, Switch } from './kit';
import { mayCount, mayRecall } from './words';
import './rules.css';

/** Sets of rules that belong together. Whether people may type is left as it is. */
const SETS: Record<'usual' | 'contest' | 'short', Omit<Settings, 'chat'>> = {
  usual: { rules: RULES, clock: SETTINGS.clock, recall: SETTINGS.recall, counter: SETTINGS.counter },
  // as at tournaments: docs/rules.md, sections 7 and 9 to 12
  contest: { rules: { ...RULES, ace: 1, report: 10, rounds: 8 }, clock: 30, recall: 'none', counter: false },
  short: { rules: { ...RULES, rounds: 4 }, clock: SETTINGS.clock, recall: SETTINGS.recall, counter: SETTINGS.counter },
};
const same = (a: Omit<Settings, 'chat'>, b: Omit<Settings, 'chat'>) =>
  a.clock === b.clock && a.recall === b.recall && a.counter === b.counter && (Object.keys(RULES) as (keyof Rules)[]).every((k) => k === 'people' || a.rules[k] === b.rules[k]);
/** The name of the whole set that is played by, if it is one. */
export const inSet = (s: Settings) => (Object.keys(SETS) as (keyof typeof SETS)[]).find((k) => same(SETS[k], s));
const ABOUT = () => ({ usual: t('打到过 A，有记牌器，能回看'), contest: t('8 副，限时，没有记牌器，不能回看'), short: t('4 副分胜负，有记牌器，能回看') });
const RARE: (keyof Rules)[] = ['ace', 'streak', 'aceDouble', 'report', 'double', 'giveLevel'];

/** `onChange` only for the host. During a match the rules stay; the clock, typing and what may be looked up do not have to. */
export function RulesForm({ settings, onChange, fixed, children }: { settings: Settings; onChange?: (s: Settings) => void; fixed?: boolean; children?: ComponentChildren }) {
  const { rules } = settings;
  const more = useSignal(RARE.some((k) => rules[k] !== RULES[k]));
  const disabled = !onChange || fixed;
  const set = (r: Partial<Rules>) => onChange?.({ ...settings, rules: { ...rules, ...r } });
  const may = wanted(settings);
  const look = (x: Partial<Lookup>) => {
    const { next: _, ...now } = settings;
    onChange?.({ ...now, ...may, ...x });
  };
  /** Some of them mean nothing where six play. */
  const has = (k: keyof Rules) => rules.people === 4 || !ONLY_FOUR.includes(k);
  const names = { usual: t('通用'), contest: t('比赛'), short: t('短场') };
  return (
    <>
      {!disabled && (
        <Group title={t('成套的规矩')} class="sets">
          {(Object.keys(SETS) as (keyof typeof SETS)[]).map((k) => {
            const on = same(SETS[k], settings);
            return <button type="button" role="radio" aria-checked={on} class={on ? 'on' : ''} onClick={() => (play('tap'), onChange({ ...settings, ...SETS[k], rules: { ...SETS[k].rules, people: rules.people } }))}><span class="label">{names[k]}<small class="note-of">{ABOUT()[k]}</small></span></button>;
          })}
        </Group>
      )}
      <Group title={t('记牌器和回看')}>
        <Choice label={t('记牌器')} disabled={!onChange} value={may.counter} options={[[true, t('允许')], [false, t('不允许')]]} onChange={(counter) => look({ counter })} note={settings.next && settings.next.counter !== settings.counter ? t('下一副生效') : t('显示外面每种牌还剩几张')} />
        <Choice label={t('回看出牌')} disabled={!onChange} value={may.recall} options={[['all', t('所有轮')], ['last', t('只看上一轮')], ['none', t('不能回看')]]} onChange={(recall) => look({ recall })} note={settings.next && settings.next.recall !== settings.recall ? t('下一副生效') : t('这一副里出过的牌')} />
      </Group>
      <Group title={t('怎么打')}>
        <Choice label={t('一场打多长')} disabled={disabled} value={rules.rounds} options={[[0, t('打到过 A')], [4, t('{n} 副', { n: 4 })], [8, t('{n} 副', { n: 8 })]]} onChange={(rounds) => set({ rounds })} />
        <Choice label={t('每手时限')} disabled={!onChange} value={settings.clock} options={[[0, t('不限')], [60, t('{n} 秒', { n: 60 })], [30, t('{n} 秒', { n: 30 })], [15, t('{n} 秒', { n: 15 })]]} onChange={(clock) => onChange?.({ ...settings, clock })} />
        <Choice label={t('洗牌')} disabled={disabled} value={rules.bunched} options={[[false, t('洗匀')], [true, t('不洗牌，炸弹多')]]} onChange={(bunched) => set({ bunched })} />
        <Switch label={t('进贡')} disabled={disabled} value={rules.tribute} onChange={(tribute) => set({ tribute })} />
      </Group>
      <Group title={t('牌桌')}>
        <Switch label={t('打字聊天')} disabled={!onChange} value={settings.chat} onChange={(chat) => onChange?.({ ...settings, chat })} />
        {children}
      </Group>
      <Group>
        <Button kind="quiet" class="more" aria-expanded={more.value} onClick={() => (more.value = !more.value)}>{t('更多规矩')}</Button>
      {more.value && (
        <>
          {has('aceDouble') && <Choice label={t('怎么算过 A')} disabled={disabled} value={rules.aceDouble} options={[[false, t('队友不是末游')], [true, t('必须双上')]]} onChange={(aceDouble) => set({ aceDouble })} />}
          <Choice label={t('打 A 不过')} disabled={disabled} value={rules.ace} options={[[0, t('三次退回 2')], [2, t('三次退回 K')], [1, t('一直打 A')]]} onChange={(ace) => set({ ace })} />
          {rules.ace !== 1 && <Choice label={t('三次怎么算')} disabled={disabled} value={rules.streak} options={[[false, t('累计')], [true, t('连续')]]} onChange={(streak) => set({ streak })} />}
          <Choice label={t('报牌')} disabled={disabled} value={rules.report} options={[[6, t('剩 {n} 张|规矩', { n: 6 })], [10, t('剩 {n} 张|规矩', { n: 10 })], [27, t('一直看得到')]]} onChange={(report) => set({ report })} />
          {has('double') && <Choice label={t('双下')} disabled={disabled} value={rules.double} options={[[3, t('升 {n} 级', { n: 3 })], [4, t('升 {n} 级', { n: 4 })]]} onChange={(double) => set({ double })} />}
          <Switch label={t('级牌还贡')} disabled={disabled} value={rules.giveLevel} onChange={(giveLevel) => set({ giveLevel })} />
        </>
      )}
      </Group>
    </>
  );
}

/** What changes a whole match, where it is not as usual: nobody should find it out while playing. */
export const unusual = ({ rules, recall, counter }: Settings): string =>
  [rules.people === 6 && t('六人三副牌'), rules.rounds && t('打 {n} 副', { n: rules.rounds }), rules.bunched && t('不洗牌'), !rules.tribute && t('不进贡'), !counter && mayCount(false), recall !== 'all' && mayRecall(recall)].filter(Boolean).join(' · ');

/** The rules in a few words: what people ask first, and whatever differs from the usual; or only what `unusual` has not said. */
export function gist(settings: Settings, rest = false): string {
  const { rules, clock, recall, counter, chat } = settings;
  // a whole set is known by its name
  const set = inSet(settings);
  if (set) return [rules.people === 6 && t('六人三副牌'), { usual: t('通用规矩'), contest: t('比赛规矩'), short: t('短场') }[set], ABOUT()[set], !chat && t('不打字聊天')].filter(Boolean).join(' · ');
  return [
    !rules.rounds && t('打到过 A'),
    !rest && unusual(settings),
    counter && mayCount(true),
    recall === 'all' && mayRecall(recall),
    rules.people === 4 && rules.aceDouble && t('双上才过 A'),
    [t('三次不过 A 退回 2'), t('一直打 A'), t('三次不过 A 退回 K')][rules.ace] + (rules.ace !== 1 && rules.streak !== RULES.streak ? t('（连续算）') : ''),
    rules.report === 27 ? t('张数一直看得到') : t('剩 {n} 张报牌', { n: rules.report }),
    rules.people === 4 && rules.double !== RULES.double && t('双下升 4 级'),
    rules.giveLevel && t('级牌可以还贡'),
    clock ? t('每手 {n} 秒', { n: clock }) : t('不限时'),
    !chat && t('不打字聊天'),
  ].filter(Boolean).join(' · ');
}
