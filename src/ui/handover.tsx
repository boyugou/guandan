// What is seen of a room that goes to another device: lending.ts has what happens.

import { useEffect } from 'preact/hooks';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { GUEST } from '../table/protocol';
import { play } from '../audio';
import { withFriends } from './kept';
import { Avatar, Button, Group, Sheet, tagOf } from './kit';
import { accept, drop, fail, give, giving, offer, refuse } from './lending';
import { borrowed, elsewhere, goThere, lookInto, matches, openAnother, session } from './state';
import './replace.css';

// ---- what is seen ----

/** For the host: whom to give it to, and how far it is. */
export function Give({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const table = session.value!.table!;
  const g = giving.value;
  // closed by whatever way: the friend is not left with a question
  useEffect(() => () => fail(null), []);
  if (g) {
    const { name, step } = g;
    const failed = { no: t('{name}没有同意接管。', { name }), busy: t('{name}的另一个页面正在进行牌局，暂时不能接管。', { name }), late: t('{name}没有及时回应。', { name }), gone: t('{name}不在线。', { name }) };
    return step === 'asks' || step === 'sends' ? (
      <Sheet title={step === 'asks' ? t('等待{name}同意', { name }) : t('正在移交房间')} onClose={onClose} class="replace">
        <p role="status">{step === 'asks' ? t('{name}同意后，房间就移交给对方。在此之前不会开始下一副。', { name }) : t('请稍等。')}</p>
        <i class="wait" />
        <Button onClick={onClose}>{t('取消')}</Button>
      </Sheet>
    ) : (
      <Sheet title={t('房间没有移交')} onClose={onClose} class="replace">
        <p role="status">{failed[step]}{t('房间仍由你管理。')}</p>
        <Button kind="main" onClick={onClose}>{t('知道了')}</Button>
        <Button onClick={() => (giving.value = null)}>{t('选择其他好友')}</Button>
      </Sheet>
    );
  }
  const loan = borrowed.value, owner = loan && (loan.name === GUEST ? t(GUEST) : loan.name);
  // a room that was lent goes back, and not on to somebody else
  const able = new Map(table.takers().filter((x) => !loan || x.key === loan.owner).map((x) => [x.seat as number, x]));
  const all = scene.seats.flatMap((s, i) => (s.kind === 'person' && !s.host && (!loan || able.has(i)) ? [{ s, i }] : []));
  return (
    <Sheet title={t('移交房间')} onClose={onClose} class="replace">
      <p>{loan ? t('这个房间属于{name}，只能交还给{name}。对方同意后，由对方管理房间，你留在自己的座位上。', { name: owner! }) : t('选择一位好友。对方同意后，由对方管理这个房间：开始牌局、更改规则、移出好友。链接不变，你留在自己的座位上。')}</p>
      {!table.between ? <p class="hint" role="status">{t('打完这一副才能移交。')}</p> : all.length ? <Group>
        {all.map(({ s, i }) => (
          <button type="button" class="go whom" key={i} disabled={!able.has(i)} onClick={() => (play('tap'), give(table, able.get(i)!, s.name))}>
            <Avatar who={s} /><span class="label">{s.name}</span><small>{able.has(i) ? t('移交') : s.here ? t('对方的版本不支持') : tagOf(s)}</small>
          </button>
        ))}
      </Group> : <p class="hint">{loan ? t('{name}不在线。', { name: owner! }) : t('没有其他玩家入座')}</p>}
      {!loan && <p class="fine">{t('移交后，牌局在对方的设备上运行，对方也会收到已移出的人的名单。对方关闭房间或离开后，这个链接仍归你使用。')}</p>}
    </Sheet>
  );
}

/** For the friend. */
export function Offered() {
  const o = offer.value!;
  const gone = session.value !== o.s;
  useEffect(() => void (gone && drop()), [gone]);
  if (gone) return null;
  const host = o.s.link.scene.value?.seats.find((x) => x.kind === 'person' && x.host)?.name ?? t('房主');
  if (o.step !== 'asked') return (
    <Sheet title={t('正在接管房间')} onClose={refuse} class="replace">
      <p role="status">{o.step === 'loads' ? t('正在加载机器人，请稍等。') : t('请稍等。')}</p>
      <i class="wait" />
      <Button onClick={refuse}>{t('取消')}</Button>
    </Sheet>
  );
  // one match with friends is kept
  const lost = matches().some((m) => withFriends(m) && (lookInto(m)?.log.length ?? 0) > 0);
  return (
    <Sheet title={t('{name}请你接管房间', { name: host })} onClose={refuse} class="replace">
      <p>{t('接管后，由你管理这个房间，牌局在你的设备上运行。你需要保持本页面打开，不要锁屏或切换到其他应用。')}</p>
      {lost && <p>{t('你保存的好友牌局会被这场牌局替换。')}</p>}
      <Button kind="main" onClick={() => void accept()}>{t('接管房间')}</Button>
      <Button onClick={refuse}>{t('不接管')}</Button>
    </Sheet>
  );
}

/** Whoever lent the room opens their own link, and the friend is still there. */
export function Elsewhere() {
  const l = elsewhere.value!;
  const name = l.name === GUEST ? t(GUEST) : l.name;
  return (
    <Sheet title={t('房间还在{name}那里', { name })} onClose={() => (elsewhere.value = null)} class="replace">
      <p>{t('{name}正在用你的链接管理房间。你可以加入，也可以换一个新链接开房间。换新链接后，旧链接不再归你使用。', { name })}</p>
      <Button kind="main" onClick={() => goThere(l.mark)}>{t('加入房间')}</Button>
      <Button onClick={openAnother}>{t('换新链接开房间')}</Button>
    </Sheet>
  );
}
