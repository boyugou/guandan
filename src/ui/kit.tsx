import { out } from './out';
import type { ComponentChildren, ComponentProps } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { t } from '../lang';
import type { Dressed } from '../looks';
import type { Sitter } from '../table/protocol';
import { portrait } from './place';
import { LEVELS } from './words';

export function Button({ kind = 'plain', class: more = '', onClick, children, ...rest }: { kind?: 'main' | 'plain' | 'quiet' | 'danger' } & ComponentProps<'button'>) {
  return (
    <button type="button" class={`button ${kind} ${more}`} onClick={(e) => (play('tap'), (onClick as ((e: unknown) => void) | undefined)?.(e))} {...rest}>
      {children}
    </button>
  );
}

/** In a row of which one is chosen, the arrows lead to the next and choose it, and Tab goes on to what follows. */
export const arrows = (e: KeyboardEvent & { currentTarget: HTMLElement }) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]:not(:disabled), [role=tab]')];
  const at = all.indexOf(e.target as HTMLElement);
  if (!d || at < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const next = all[(at + d + all.length) % all.length];
  next.focus();
  next.click();
};
export function Choice<T extends string | number | boolean>({ label, value, options, onChange, disabled, note }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean; /** what the chosen one means, where its name does not say it */ note?: string | false }) {
  const known = options.some(([v]) => v === value);
  return (
    <div class="choice" role="radiogroup" aria-label={label} aria-disabled={disabled} onKeyDown={arrows}>
      <span class="label">{label}{note && <small class="note-of">{note}</small>}</span>
      <div class="options">
        {options.map(([v, name], i) => (
          <button type="button" role="radio" aria-checked={v === value} tabIndex={v === value || (!known && !i) ? 0 : -1} disabled={disabled} class={v === value ? 'on' : ''} onClick={() => (play('tap'), onChange(v))}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** On or off. The whole row is the button. */
export const Switch = ({ label, value, onChange, disabled, note }: { label: string; note?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => (
  <button type="button" role="switch" class="choice switch" aria-checked={value} disabled={disabled} onClick={() => (play('tap'), onChange(!value))}><span class="label">{label}{note && <small class="note-of">{note}</small>}</span><i aria-hidden="true" /></button>
);

/** What is so and cannot be changed here. */
export const Fact = ({ label, value, note }: { label: string; value: ComponentChildren; note?: string | false }) => (
  <div class="choice fact"><dt class="label">{label}{note && <small class="note-of">{note}</small>}</dt><dd>{value}</dd></div>
);

/** A row that leads somewhere or does something. */
export const Go = ({ onClick, children, note, leaves, value, still, ...rest }: { onClick: () => void; children: ComponentChildren; /** how it is now, at the right */ value?: string; /** it leads nowhere and is done at once */ still?: boolean; 'aria-label'?: string; /** below it, in small: what it is for */ note?: string; /** it ends something */ leaves?: boolean }) => (
  <button type="button" class={`go ${leaves ? 'leaves' : ''} ${still ? 'still' : ''}`} {...rest} onClick={() => (play('tap'), onClick())}><span class="label">{children}{note && <small class="note-of">{note}</small>}</span>{value && <span class="now">{value}</span>}</button>
);

/** Settings that belong together: one below the other, and nothing beside anything. */
export const Group = ({ title, hint, facts, part, class: more = '', children }: { title?: string; /** below the title */ hint?: string; /** nothing in it can be changed */ facts?: boolean; part?: string; class?: string; children: ComponentChildren }) => (
  <section class={`group ${more}`} data-part={part}>{title && <h3>{title}{hint && <small>{hint}</small>}</h3>}{facts ? <dl class="rows-of">{children}</dl> : <div class="rows-of">{children}</div>}</section>
);

const ICONS = {
  gear: 'M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm9 5.1v-2.6l-2.5-.5-.8-1.9 1.4-2.1-1.8-1.9-2.2 1.5-1.8-.8L12.7 2.4h-2.6L9.6 5l-1.9.8-2.1-1.5-1.9 1.9 1.5 2.1-.8 1.9-2.5.5v2.6l2.5.5.8 1.9-1.5 2.1 1.9 1.9 2.1-1.5 1.9.8.5 2.6h2.6l.6-2.6 1.8-.8 2.2 1.5 1.8-1.9-1.4-2.1.8-1.9Z',
  pen: 'M5 19l1-4.5L16.5 4 20 7.5 9.5 18ZM14 6.5 17.5 10',
  talk: 'M4 4h16v12H11l-5 4v-4H4Z',
  back: 'M15 4 7 12l8 8',
  next: 'm9 4 8 8-8 8',
  tick: 'm5 12.5 4.5 4.5L19 7.5',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  heard: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4ZM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  hushed: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4ZM15.5 9.5l5 5M20.5 9.5l-5 5',
  micOff: 'M9 9v2a3 3 0 0 0 4.6 2.5M15 10V6a3 3 0 0 0-5.7-1.3M5.5 11a6.5 6.5 0 0 0 10.2 5.3M18.5 11a6.5 6.5 0 0 1-.7 3M12 17.5V21M8.5 21h7M4 3.5l16 17',
  close: 'M5 5l14 14M19 5 5 19',
  robot: 'M12 3v3M6 7h12v11H6ZM9.5 11v2M14.5 11v2M3 11v4M21 11v4',
  count: 'M5 20V9M12 20V4M19 20v-7',
  past: 'M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 8v4.4l3 2',
  sort: 'M5 5v14M5 19l-2.5-3M5 19l2.5-3M11 6h10M11 12h7M11 18h4',
  tune: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
  undo: 'M9 5 4 10l5 5M4 10h10a5.5 5.5 0 0 1 0 11h-4',
  group: 'M4 7h9v12H4ZM8 4h9v12',
  swap: 'M4 8h14l-4-4M20 16H6l4 4',
  sound: 'M4 9.5v5h3.5L12 19V5L7.5 9.5ZM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  more: 'M4.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0ZM11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0ZM17.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0Z',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3ZM5 17a3 3 0 0 1 3-3h11',
};
export const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill={name === 'gear' ? 'currentColor' : 'none'} fill-rule="evenodd" stroke={name === 'gear' ? 'none' : 'currentColor'} stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d={ICONS[name]} />
  </svg>
);
export const IconButton = ({ name, label, on, ...rest }: { name: keyof typeof ICONS; label: string; on?: boolean } & ComponentProps<'button'>) => (
  <button type="button" class={`icon-button ${on ? 'on' : ''}`} aria-label={label} title={label} aria-pressed={on} {...rest}>
    <Icon name={name} />
  </button>
);

/** An egg as a picture, or as several that lie one over the other. */
export const Portrait = ({ who, mood }: { who: Dressed; mood?: 'gold' | 'cracked' }) => <>{portrait(who, mood).map((src) => <img key={src} src={src} alt="" draggable={false} />)}</>;
export const Avatar = ({ who, mood }: { who: Sitter; mood?: 'gold' | 'cracked' }) => (
  <span class={`egg ${who.kind} ${who.kind === 'person' && !who.here ? 'away' : ''}`} aria-hidden="true">
    <Portrait who={who} mood={mood} />
  </span>
);
export const tagOf = (s: Sitter) => (s.kind === 'empty' ? null : s.kind === 'robot' ? LEVELS[s.level] : !s.here ? t('掉线了') : s.auto ? t('托管') : out.value.has(s.id) ? t('暂时离开') : null);

/** A sheet over everything. Closes by its button, Escape, or a tap beside it. */
export function Sheet({ title, head, onClose, children, class: more = '' }: { title: string; /** beside the title */ head?: ComponentChildren; onClose: () => void; children: ComponentChildren; class?: string }) {
  const box = useRef<HTMLDivElement>(null);
  // at once and not after the next picture: a key pressed until then would be lost
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    addEventListener('keydown', key, true);
    return () => {
      removeEventListener('keydown', key, true);
      before?.focus?.();
    };
  }, []);
  return (
    <div class="shade" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class={`sheet ${more}`} role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1}>
        <header><h2>{title}</h2>{head}<IconButton name="close" label={t('关闭')} onClick={onClose} /></header>
        <div class="body">{children}</div>
      </div>
    </div>
  );
}
