import { useMemo } from 'preact/hooks';
import { play } from '../audio';
import { lang, t } from '../lang';
import { Sheet } from './kit';
import { withFriends, type Kept } from './kept';
import { choosing, goOn, lookInto, matches } from './state';
import { RANKS } from './words';

const when = (at: number) => new Intl.DateTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
/** With whom a match is, which level it has come to, and when it was played. */
function about(m: Kept) {
  const names = m.chairs.flatMap(({ person }) => (person && !person.host ? [person.name] : []));
  const look = lookInto(m);
  return {
    who: !withFriends(m) ? t('人机对战') : names.length ? t('和{names}的牌局', { names: names.join(t('、')) }) : t('和好友的牌局'),
    how: [look && t('打 {level}', { level: RANKS[look.level] }), m.at && when(m.at)].filter(Boolean).join(t('，')),
  };
}

/** Beside 继续牌局: which match that is. `alone`: nothing beside it says what it is about. */
export function Last({ m, alone }: { m: Kept; alone?: boolean }) {
  const { who, how } = useMemo(() => about(m), [m, lang.value]);
  return <small class="which"><span>{alone ? t('上次：{match}', { match: who }) : who}</span>{how && <i>{how}</i>}</small>;
}

export function Choosing() {
  const close = () => (choosing.value = false);
  return (
    <Sheet title={t('继续哪一场？')} onClose={close} class="practice from">
      <div class="rows">
        {matches().map((m, i) => {
          const { who, how } = about(m);
          return <button key={i} type="button" onClick={() => (play('tap'), close(), void goOn(m))}><span>{who}<small>{how}</small></span></button>;
        })}
      </div>
    </Sheet>
  );
}
