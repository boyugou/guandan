// What the whole table has in common: the host decides it, and everybody can read it.

import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { ONLY_FOUR, RULES, type Rules } from '../engine/engine';
import { t } from '../lang';
import type { Lookup, Settings } from '../table/protocol';
import { SETTINGS, wanted } from '../table/settings';
import { Button, Choice, Fact, Group, Switch } from './kit';
import { mayCount, mayHint, mayRecall } from './words';
import './rules.css';

/** Sets of rules that belong together. Whether people may type is left as it is. */
type Plan = 'usual' | 'contest' | 'short';
const SETS: Record<Plan, Omit<Settings, 'chat'>> = {
  usual: { rules: RULES, clock: SETTINGS.clock, recall: SETTINGS.recall, counter: SETTINGS.counter, hint: SETTINGS.hint },
  // as at tournaments: docs/rules.md, sections 7 and 9 to 12
  contest: { rules: { ...RULES, ace: 1, report: 10, rounds: 8 }, clock: 30, recall: 'none', counter: false, hint: false },
  short: { rules: { ...RULES, rounds: 4 }, clock: SETTINGS.clock, recall: SETTINGS.recall, counter: SETTINGS.counter, hint: SETTINGS.hint },
};
const same = (a: Omit<Settings, 'chat'>, b: Omit<Settings, 'chat'>) =>
  a.clock === b.clock && a.recall === b.recall && a.counter === b.counter && a.hint === b.hint && (Object.keys(RULES) as (keyof Rules)[]).every((k) => k === 'people' || a.rules[k] === b.rules[k]);
/** The name of the whole set that is played by, if it is one. */
export const inSet = (s: Settings) => (Object.keys(SETS) as (keyof typeof SETS)[]).find((k) => same(SETS[k], s));
const ABOUT = () => ({ usual: t('打到过 A，有记牌器，能回看'), contest: t('8 副，限时，没有记牌器，不能回看，不能用提示'), short: t('4 副分胜负，有记牌器，能回看') });
const RARE: (keyof Rules)[] = ['ace', 'streak', 'aceDouble', 'report', 'double', 'giveLevel'];

/** `onChange` only for the host. During a match the rules stay; the clock, typing and what may be looked up do not have to. What one cannot change is there to be read, and not as a button that does nothing. */
export function RulesForm({ settings, onChange, fixed, robots }: { settings: Settings; onChange?: (s: Settings) => void; fixed?: boolean; robots?: ComponentChildren }) {
  const { rules } = settings;
  const more = useSignal(RARE.some((k) => rules[k] !== RULES[k]));
  const host = !!onChange, free = host && !fixed;
  const set = (r: Partial<Rules>) => onChange?.({ ...settings, rules: { ...rules, ...r } });
  const may = wanted(settings);
  const look = (x: Partial<Lookup>) => {
    const { next: _, ...now } = settings;
    onChange?.({ ...now, ...may, ...x });
  };
  /** Some of them mean nothing where six play. */
  const has = (k: keyof Rules) => rules.people === 4 || !ONLY_FOUR.includes(k);
  const names = { usual: t('通用'), contest: t('比赛'), short: t('短场') };
  const plan = inSet(settings);
  const one = <T extends string | number | boolean>(open: boolean, label: string, value: T, options: [T, string][], onChange: (v: T) => void, note?: string) =>
    open ? <Choice label={label} value={value} options={options} onChange={onChange} note={note} /> : <Fact label={label} value={options.find(([v]) => v === value)?.[1] ?? String(value)} note={note} />;
  const yes = (open: boolean, label: string, value: boolean, onChange: (v: boolean) => void) => (open ? <Switch label={label} value={value} onChange={onChange} /> : <Fact label={label} value={value ? t('开') : t('关')} />);
  const clock = one(host, t('出牌时限'), settings.clock, [[0, t('不限')], [60, t('{n} 秒', { n: 60 })], [30, t('{n} 秒', { n: 30 })], [15, t('{n} 秒', { n: 15 })]], (clock) => onChange?.({ ...settings, clock }));
  const match = (
    <>
      {one(free, t('一场的长度'), rules.rounds, [[0, t('打到过 A')], [4, t('{n} 副', { n: 4 })], [8, t('{n} 副', { n: 8 })]], (rounds) => set({ rounds }))}
      {yes(free, t('进贡'), rules.tribute, (tribute) => set({ tribute }))}
      {one(free, t('洗牌'), rules.bunched, [[false, t('完全洗匀')], [true, t('不洗牌，炸弹多')]], (bunched) => set({ bunched }))}
    </>
  );
  const rare = (
    <>
      {has('aceDouble') && one(free, t('过 A 的条件'), rules.aceDouble, [[false, t('队友不是末游')], [true, t('队友是二游')]], (aceDouble) => set({ aceDouble }))}
      {one(free, t('打 A 三次没过'), rules.ace, [[0, t('退回 2')], [2, t('退回 K')], [1, t('继续打 A')]], (ace) => set({ ace }))}
      {rules.ace !== 1 && one(free, t('没过次数'), rules.streak, [[false, t('累计计算')], [true, t('连续才算')]], (streak) => set({ streak }))}
      {one(free, t('报剩余张数'), rules.report, [[6, t('剩 {n} 张|规矩', { n: 6 })], [10, t('剩 {n} 张|规矩', { n: 10 })], [27, t('始终显示')]], (report) => set({ report }))}
      {has('double') && one(free, t('双下'), rules.double, [[3, t('升 {n} 级', { n: 3 })], [4, t('升 {n} 级', { n: 4 })]], (double) => set({ double }))}
      {yes(free, t('可以用级牌还贡'), rules.giveLevel, (giveLevel) => set({ giveLevel }))}
    </>
  );
  return (
    <>
      {free && <Group><Choice<string> label={t('规则方案')} value={plan ?? ''} options={(Object.keys(SETS) as Plan[]).map((k): [string, string] => [k, names[k]])} onChange={(k) => onChange({ ...settings, ...SETS[k as Plan], rules: { ...SETS[k as Plan].rules, people: rules.people } })} note={plan ? ABOUT()[plan] : t('已自定义。选择一种方案会替换下面的规则')} /></Group>}
      <Group title={t('记牌器、回看和提示')} facts={!host}>
        {one(host, t('记牌器'), may.counter, [[true, t('允许')], [false, t('不允许')]], (counter) => look({ counter }), settings.next && settings.next.counter !== settings.counter ? t('下一副生效') : t('显示外面每种牌还剩几张'))}
        {one(host, t('回看出牌'), may.recall, [['all', t('所有轮')], ['last', t('只看上一轮')], ['none', t('不能回看')]], (recall) => look({ recall }), settings.next && settings.next.recall !== settings.recall ? t('下一副生效') : t('这一副里出过的牌'))}
        {one(host, t('提示'), may.hint, [[true, t('允许')], [false, t('不允许')]], (hint) => look({ hint }), settings.next && settings.next.hint !== settings.hint ? t('下一副生效') : t('点“提示”，显示推荐的出法'))}
      </Group>
      <Group title={t('对局')} facts={!host}>{clock}{!(host && fixed) && match}</Group>
      <Group title={t('聊天')} facts={!host}>{yes(host, t('打字聊天'), settings.chat, (chat) => onChange?.({ ...settings, chat }))}</Group>
      {robots && <Group title={t('机器人')}>{robots}</Group>}
      {free ? (
        <Group>
          <Button kind="quiet" class="more" aria-expanded={more.value} onClick={() => (more.value = !more.value)}>{t('更多规则')}</Button>
          {more.value && rare}
        </Group>
      ) : host ? <Group title={t('本场规则')} hint={t('下一场开始前可以修改')} facts>{match}{rare}</Group> : <Group title={t('更多规则')} facts>{rare}</Group>}
    </>
  );
}

/** What changes a whole match, where it is not as usual: nobody should find it out while playing. */
export const unusual = ({ rules, recall, counter, hint }: Settings): string =>
  [rules.people === 6 && t('六人三副牌'), rules.rounds && t('打 {n} 副', { n: rules.rounds }), rules.bunched && t('不洗牌'), !rules.tribute && t('不进贡'), !counter && mayCount(false), recall !== 'all' && mayRecall(recall), !hint && mayHint(false)].filter(Boolean).join(' · ');

/** The rules in a few words: what people ask first, and whatever differs from the usual; or only what `unusual` has not said. */
export function gist(settings: Settings, rest = false): string {
  const { rules, clock, recall, counter, chat } = settings;
  // a whole set is known by its name
  const set = inSet(settings);
  if (set) return [rules.people === 6 && t('六人三副牌'), { usual: t('通用规则'), contest: t('比赛规则'), short: t('短场') }[set], ABOUT()[set], !chat && t('不打字聊天')].filter(Boolean).join(' · ');
  return [
    !rules.rounds && t('打到过 A'),
    !rest && unusual(settings),
    counter && mayCount(true),
    recall === 'all' && mayRecall(recall),
    rules.people === 4 && rules.aceDouble && t('队友是二游才过 A'),
    [t('打 A 三次没过退回 2'), t('继续打 A'), t('打 A 三次没过退回 K')][rules.ace] + (rules.ace !== 1 && rules.streak !== RULES.streak ? t('（连续三次才算）') : ''),
    rules.report === 27 ? t('始终显示剩余张数') : t('剩 {n} 张起显示张数', { n: rules.report }),
    rules.people === 4 && rules.double !== RULES.double && t('双下升 4 级'),
    rules.giveLevel && t('可以用级牌还贡'),
    clock ? t('每手 {n} 秒', { n: clock }) : t('不限时'),
    !chat && t('不打字聊天'),
  ].filter(Boolean).join(' · ');
}
