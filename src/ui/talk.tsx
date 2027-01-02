// Talking: faces, phrases, and sentences of one's own.

import { signal, useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { play } from '../audio';
import { Phase } from '../engine/engine';
import { each, t } from '../lang';
import type { Scene } from '../table/protocol';
import { cleanWords, FIRST, LONGEST, maySpeak, PHRASES } from '../table/say';
import { Comings } from './comings';
import { IconButton } from './kit';
import { bubbleAt, lately, silence, silenced, tell, write, writing } from './said';
import { session } from './state';
import { stage } from './stage';
import { FACES, fitting } from './words';
import './talk.css';

/** The other people at the table. Robots do not read. */
const others = (scene: Scene) => scene.seats.flatMap((s, i) => (s.kind === 'person' && i !== scene.me ? [s] : []));

/** Room changes and chat share the space between the levels and the buttons during a hand. */
export function TableMessages({ scene, onRead }: { scene: Scene; onRead?: () => void }) {
  return (
    <div class="remarks" aria-live="polite">
      <Comings />
      {onRead && scene.look?.last && <Remark scene={scene} onRead={onRead} />}
    </div>
  );
}

/** With cards on the table the newest remark goes between the score and tools. A long message
 * and earlier messages can be read in full without changing the hand. */
function Remark({ scene, onRead }: { scene: Scene; onRead: () => void }) {
  const newest = scene.seats.flatMap((who, seat) => {
    const said = bubbleAt(scene, seat);
    return said ? [{ who, seat, said }] : [];
  }).sort((a, b) => b.said.key - a.said.key)[0];
  if (!newest) return null;
  const { who, seat, said } = newest;
  const name = seat === scene.me ? t('你') : who.name;
  const words = <><b>{name}</b><span class={`says ${said.stay ? 'typed' : ''} ${said.face ? 'face' : ''}`}>{said.text}</span></>;
  const canRead = said.stay && others(scene).length > 0;
  return canRead ? <button type="button" class="remark" title={t('聊天记录')} onClick={onRead}>{words}</button>
    : <div class="remark">{words}</div>;
}

/** The phrases by what they are for, the most used first. Their places never change. Numbers are those of `PHRASES`. */
const GROUPS: { name: string; of: number[] }[] = each(() => [
  { name: t('催牌'), of: [12, 1, 13, 8, 14] },
  { name: t('虚张声势'), of: [31, 27, 24, 25, 33, 28, 29, 26] },
  { name: t('夸牌和玩笑'), of: [9, 2, 15, 32, 16, 17, 30] },
  { name: t('对队友'), of: [18, 34, 19, 7, 20] },
  { name: t('牌局前后'), of: [10, 11, 21, 22, 23] },
]);
/** The group that was open last. */
const group = signal(0);

export function Talk({ scene, low, history = false, onSay, onClose }: { scene: Scene; history?: boolean; /** wide, where there is little height above the buttons */ low?: boolean; onSay: (n: number) => void; onClose: () => void }) {
  const list = useSignal(history);
  const people = others(scene);
  // chosen once: nothing moves under the finger when somebody plays
  const [now] = useState(() => fitting(scene));
  const phrase = (n: number) => <button type="button" key={n} onClick={() => onSay(FIRST + n)}>{PHRASES[n]}</button>;
  useEffect(() => {
    const away = (e: PointerEvent) => (e.target as Element).closest('.talk, .talk-button') || onClose();
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, []);
  return (
    <div class={`talk ${people.length ? 'with-people' : ''} ${low ? 'low' : ''}`}>
      {people.length > 0 && (
        <div class="own-words">
          {scene.settings.chat ? <button type="button" class="write" onClick={() => (write(), onClose())}>{t('输入文字…')}</button> : <p>{t('房主已关闭打字聊天')}</p>}
          <button type="button" class="lately" aria-pressed={list.value} onClick={() => (play('tap'), (list.value = !list.value))}>{list.value ? t('表情和短句') : t('聊天记录')}</button>
        </div>
      )}
      {list.value && people.length > 0 ? <Lately scene={scene} /> : (
        <>
          <div class="faces">{FACES.map((f, i) => <button type="button" onClick={() => onSay(i)}>{f}</button>)}</div>
          <div class="phrases usual" role="group" aria-label={t('现在常用')}><b>{t('现在常用')}</b>{now.map(phrase)}</div>
          <div class="purposes">{GROUPS.map(({ name }, i) => <button type="button" key={i} aria-pressed={group.value === i} onClick={() => (play('tap'), (group.value = i))}>{name}</button>)}</div>
          <div class="phrases all">{GROUPS[group.value].of.map(phrase)}</div>
        </>
      )}
    </div>
  );
}

function Lately({ scene }: { scene: Scene }) {
  const box = useRef<HTMLOListElement>(null);
  const said = lately.value.filter((s) => s.mine || !silenced.value.has(s.id));
  useLayoutEffect(() => void (box.current!.scrollTop = box.current!.scrollHeight), [said.length]);
  return (
    <div class="lately-list">
      <div class="silence">
        {others(scene).map((p) => {
          const off = silenced.value.has(p.id);
          return <button type="button" key={p.id} aria-pressed={off} class={off ? 'off' : ''} onClick={() => (play('tap'), silence(p.id, !off))}><b>{p.name}</b>{off ? t('已屏蔽') : t('屏蔽')}</button>;
        })}
      </div>
      <ol ref={box}>{said.length ? said.map((s) => <li key={s.key}><b class={s.mine ? 'mine' : ''}>{s.mine ? t('你') : s.name}</b><span>{s.text}</span></li>) : <li class="none">{t('暂无消息')}</li>}</ol>
    </div>
  );
}

const sent: number[] = [];
let draft = '';

/** Brings the keyboard for a field, and says where the line with it stands: at the upper edge of what the keyboard leaves. */
export function useAbove(field: { current: HTMLInputElement | null }) {
  const view = useSignal({ top: 0, left: 0, width: innerWidth, height: innerHeight });
  // before the next picture, or an iPhone does not bring its keyboard
  useLayoutEffect(() => {
    field.current!.focus({ preventScroll: true });
    const v = window.visualViewport;
    const see = () => v && (view.value = { top: v.offsetTop, left: v.offsetLeft, width: v.width, height: v.height });
    see();
    v?.addEventListener('resize', see);
    v?.addEventListener('scroll', see);
    return () => {
      v?.removeEventListener('resize', see);
      v?.removeEventListener('scroll', see);
      scrollTo(0, 0);
    };
  }, []);
  const { top, left, width, height } = view.value;
  const { turned, h } = stage.value;
  return { height, place: { class: `writer ${turned ? 'upright' : ''}`, style: turned ? { left: `${top}px`, top: `${h - left}px`, width: `${width}px` } : { left: `${left}px`, top: `${top}px`, width: `${width}px` } } };
}

/**
 * The field to type in. It stands at the upper edge of what can be seen: the keyboard of a phone held sideways covers the
 * lower half, and a field above it is never scrolled into view, so the page stays where it is. On a page that lies on its
 * side it stands upright, as the keyboard does.
 */
export function Writer({ scene }: { scene: Scene }) {
  const field = useRef<HTMLInputElement>(null);
  const words = useSignal(draft);
  const hasty = useSignal(false);
  const { look, settings } = scene;
  const close = () => {
    field.current?.blur();
    writing.value = false;
  };
  const allowed = settings.chat && !!look && others(scene).length > 0;
  useEffect(() => void (allowed || close()), [allowed]);
  const { place, height } = useAbove(field);
  const put = (text: string) => {
    hasty.value = false;
    words.value = draft = text;
  };
  const send = () => {
    const text = cleanWords(words.value);
    if (!text) return close();
    // while the line is broken it stays in the field
    if (session.value?.link.state.value !== 'open') return;
    if (!maySpeak(sent, Date.now())) return void (hasty.value = true);
    tell(text);
    put('');
    close();
  };
  const length = [...words.value].length;
  const mine = look && look.current === look.me && look.phase <= Phase.Play;
  const said = lately.value.filter((s) => s.mine || !silenced.value.has(s.id)).slice(-2);
  return (
    <div {...place}>
      <form onSubmit={(e) => (e.preventDefault(), send())}>
        <input ref={field} value={words.value} aria-label={t('发给所有人')} placeholder={t('发给所有人，最多 {n} 个字', { n: LONGEST })} enterkeyhint="send" autocomplete="off" maxLength={LONGEST * 2}
          onInput={(e) => {
            const el = e.currentTarget as HTMLInputElement;
            // what is being composed is still longer than what it will be
            if (!(e as InputEvent).isComposing && [...el.value].length > LONGEST) el.value = [...el.value].slice(0, LONGEST).join('');
            put(el.value);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') close();
            // the Enter that ends a word of Chinese does not send it; Safari says so only by the code
            else if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault();
          }}
          onBlur={() => words.value.trim() || (writing.value = false)} />
        {length > LONGEST - 15 && <small class={length > LONGEST ? 'much' : ''}>{LONGEST - length}</small>}
        {/* a finger on a button would take the keyboard away first */}
        <button type="submit" class="send" disabled={!words.value.trim()} onPointerDown={(e) => e.preventDefault()}>{t('发送')}</button>
        <IconButton name="close" label={t('取消')} onPointerDown={(e) => e.preventDefault()} onClick={close} />
      </form>
      <p class="beside" role="status">{hasty.value ? <em>{t('发送太频繁，请稍等')}</em> : mine ? <em>{t('轮到你出牌了')}</em> : null}</p>
      {height > 130 && said.length > 0 && <ol>{said.map((s) => <li key={s.key}><b>{s.mine ? t('你') : s.name}</b>{s.text}</li>)}</ol>}
    </div>
  );
}
