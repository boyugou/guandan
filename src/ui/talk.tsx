// Talking: faces, phrases, and sentences of one's own.

import { signal, useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { play } from '../audio';
import { Phase } from '../engine/engine';
import { each, lang, LANGS, phrase, t } from '../lang';
import { FIRST } from '../lang/phrases';
import type { Scene } from '../table/protocol';
import { cleanWords, LONGEST, maySpeak } from '../table/say';
import { Comings } from './comings';
import { IconButton } from './kit';
import { bubbleAt, type Bubble as Said, heard, lately, refused, tell, write, writing } from './said';
import { block, blocked } from '../mutes';
import { REPORT_TO } from './report';
import { session, sheet } from './state';
import { stage } from './stage';
import { FACES, fitting } from './words';

/** The other people at the table. Robots do not read. */
const others = (scene: Scene) => scene.seats.flatMap((s, i) => (s.kind === 'person' && i !== scene.me ? [s] : []));

/** What is said while people wait at the seats, where no table listens yet. */
export function useSaid() {
  const { link } = session.value!;
  useEffect(() => {
    link.onsay = link.onwrite = (seat: number, what: number | string) => heard(link.scene.peek(), seat, what);
    link.onno = (why) => why === 'slow' && refused();
  }, [link]);
}

/** The button for it and what it opens, in a room with other people. */
export function SeatTalk({ scene }: { scene: Scene }) {
  const open = useSignal(false);
  const some = others(scene).length > 0;
  useEffect(() => void (some || (open.value = false)), [some]);
  if (!some) return null;
  return (
    <>
      <IconButton name="talk" label={t('聊天')} class="icon-button talk-button" onClick={() => (open.value = !open.value)} />
      {open.value && <Talk scene={scene} onClose={() => (open.value = false)} onSay={(what) => (session.value!.link.ask({ do: 'say', what }), (open.value = false))} />}
    </>
  );
}

/** Above the egg of whoever speaks: `head` is where it ends, in the real place. */
export function SeatBubble({ scene, seat, head }: { scene: Scene; seat: number; head?: readonly [number, number] }) {
  const said = bubbleAt(scene, seat);
  if (!said) return null;
  return <span key={said.key} role="status" class={`says at-seat ${said.face ? 'face' : ''} ${said.stay ? 'typed' : ''}`} style={{ '--stay': `${said.stay}ms`, ...(head && { '--head-x': `${head[0]}px`, '--head-y': `${head[1]}px` }) }}>{said.text}</span>;
}

/** Room changes and chat share the space between the levels and the buttons during a hand. */
export function TableMessages({ scene, onRead, here = () => !!scene.look?.last, below }: { scene: Scene; onRead?: () => void; /** whether this stands here, and not beside whoever says it */ here?: (seat: number, said: Said) => boolean; /** after a round: from where to where on the table and at which height, null for where it always is. Who comes and goes is told elsewhere then. */ below?: [number, number, number] | null }) {
  return (
    <div class={`remarks ${below ? 'below' : ''}`} style={below ? { left: `${below[0]}px`, width: `${below[1] - below[0]}px`, top: `${below[2]}px` } : undefined} aria-live="polite">
      {below === undefined && <Comings />}
      {onRead && <Remark scene={scene} onRead={onRead} here={here} />}
    </div>
  );
}

/** With cards on the table the newest remark goes between the score and tools. A long message
 * and earlier messages can be read in full without changing the hand. */
function Remark({ scene, onRead, here }: { scene: Scene; onRead: () => void; here: (seat: number, said: Said) => boolean }) {
  const newest = scene.seats.flatMap((who, seat) => {
    const said = bubbleAt(scene, seat);
    return said && here(seat, said) ? [{ who, seat, said }] : [];
  }).sort((a, b) => b.said.key - a.said.key)[0];
  if (!newest) return null;
  const { who, seat, said } = newest;
  const name = seat === scene.me ? t('你') : who.name;
  const words = <><b>{name}</b><span class={`says ${said.stay ? 'typed' : ''} ${said.face ? 'face' : ''}`}>{said.text}</span></>;
  const canRead = said.stay && others(scene).length > 0;
  return canRead ? <button type="button" class={`remark ${said.stay ? '' : 'brief'}`} title={t('聊天记录')} onClick={onRead}>{words}</button>
    : <div class={`remark ${said.stay ? '' : 'brief'}`}>{words}</div>;
}

/** What the phrases are for. Which ones each language offers stands in src/lang/xx.phrases.ts; their places never change. */
const GROUPS = each(() => [t('催牌'), t('虚张声势'), t('斗嘴'), t('对队友'), t('牌局前后')]);
/** The group that was open last. */
const group = signal(0);

export function Talk({ scene, low, history = false, onSay, onClose }: { scene: Scene; history?: boolean; /** wide, where there is little height above the buttons */ low?: boolean; onSay: (n: number) => void; onClose: () => void }) {
  const list = useSignal(history);
  const people = others(scene);
  const { offers } = LANGS[lang.value].phrases;
  // chosen once: nothing moves under the finger when somebody plays
  const [now] = useState(() => fitting(scene).filter((n) => !scene.look || offers.flat().includes(n)));
  const button = (n: number) => <button type="button" key={n} onClick={() => onSay(FIRST + n)}>{phrase(n)}</button>;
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
          <div class="phrases usual" role="group" aria-label={t('现在常用')}><b>{t('现在常用')}</b>{now.slice(0, low ? 3 : 2).map(button)}</div>
          <div class="purposes">{GROUPS.map((name, i) => <button type="button" key={i} aria-pressed={group.value === i} onClick={() => (play('tap'), (group.value = i))}>{name}</button>)}</div>
          <div class="phrases all">{offers[group.value].map(button)}</div>
        </>
      )}
    </div>
  );
}

function Lately({ scene }: { scene: Scene }) {
  const box = useRef<HTMLOListElement>(null);
  const said = lately.value.filter((s) => s.mine || !blocked.value.has(s.id));
  useLayoutEffect(() => void (box.current!.scrollTop = box.current!.scrollHeight), [said.length]);
  return (
    <div class="lately-list">
      <div class="silence">
        {others(scene).map((p) => {
          const off = blocked.value.has(p.id);
          return <button type="button" key={p.id} aria-pressed={off} class={off ? 'off' : ''} onClick={() => (play('tap'), block(p.id, !off))}><b>{p.name}</b>{off ? t('已屏蔽') : t('屏蔽')}</button>;
        })}
        {REPORT_TO && <button type="button" onClick={() => (play('tap'), (sheet.value = 'report'))}>{t('举报玩家')}</button>}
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
  const warning = useSignal('');
  const { look, settings } = scene;
  const close = () => {
    field.current?.blur();
    writing.value = false;
  };
  const allowed = settings.chat && others(scene).length > 0;
  useEffect(() => void (allowed || close()), [allowed]);
  const { place, height } = useAbove(field);
  const put = (text: string) => {
    warning.value = '';
    words.value = draft = text;
  };
  const send = () => {
    const text = cleanWords(words.value);
    if (!text) return void (warning.value = t('请修改内容后再发送'));
    // while the line is broken it stays in the field
    if (session.value?.link.state.value !== 'open') return;
    if (!maySpeak(sent, Date.now())) return void (warning.value = t('发送太频繁，请稍等'));
    tell(text);
    put('');
    close();
  };
  const length = [...words.value].length;
  const mine = look && look.current === look.me && look.phase <= Phase.Play;
  const said = lately.value.filter((s) => s.mine || !blocked.value.has(s.id)).slice(-2);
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
      <p class="beside" role="status">{warning.value ? <em>{warning.value}</em> : mine ? <em>{t('轮到你出牌了')}</em> : null}</p>
      {height > 130 && said.length > 0 && <ol>{said.map((s) => <li key={s.key}><b>{s.mine ? t('你') : s.name}</b>{s.text}</li>)}</ol>}
    </div>
  );
}
