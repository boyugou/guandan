// One's own record, to be read and to be thrown away.

import { useSignal } from '@preact/signals';
import type { Tally } from '../record';
import { lang, LANGS, t } from '../lang';
import { Button, Sheet } from './kit';
import { forget, record } from './record';
import { sheet } from './state';
import './book.css';

const share = ([n, won]: Tally) => (n ? `${Math.round((won / n) * 100)}%` : '');
const Of = ({ tally, label }: { tally: Tally; label: string }) => (
  <div><b>{tally[1]}<i>/{tally[0]}</i></b><span>{label}{tally[0] > 0 && <em>{share(tally)}</em>}</span></div>
);
const Cell = ({ tally }: { tally: Tally }) => <td>{tally[0] ? <>{tally[1]}<i>/{tally[0]}</i></> : <i>—</i>}</td>;

export function RecordSheet() {
  const r = record.value;
  const sure = useSignal(false);
  const robots = { name: t('机器人'), ...r.robots };
  const rows = [...r.people, ...(robots.with[0] || robots.against[0] ? [robots] : [])];
  return (
    <Sheet title={t('战绩')} onClose={() => (sheet.value = 'settings')} class="record">
      {!r.rounds[0] ? <p>{t('还没有。打完一副就有了。')}</p> : (
        <>
          <div class="sums">
            <Of tally={r.matches} label={t('场赢了')} />
            <Of tally={r.rounds} label={t('副赢了')} />
            <div><b>{r.places[0]}</b><span>{t('头游')}<em>{share([r.rounds[0], r.places[0]])}</em></span></div>
            <div><b>{r.double}</b><span>{t('双下对家')}</span></div>
            <div><b>{r.doubled}</b><span>{t('被双下')}</span></div>
          </div>
          <table>
            <thead><tr><th>{t('和谁打')}</th><th>{t('一队，赢')}</th><th>{t('对面，赢')}</th></tr></thead>
            <tbody>{rows.map((p) => <tr key={p.name}><th>{p.name}</th><Cell tally={p.with} /><Cell tally={p.against} /></tr>)}</tbody>
          </table>
        </>
      )}
      <footer>
        <p class="fine">{r.since ? t('从 {day} 记起。', { day: new Date(r.since).toLocaleDateString(LANGS[lang.value].html, { year: 'numeric', month: 'long', day: 'numeric' }) }) : ''}{t('只记在这台设备上，不发给谁。托管打完的那副不算。')}</p>
        {r.rounds[0] > 0 && (sure.value
          ? <span><Button kind="danger" onClick={() => (forget(), (sure.value = false))}>{t('都擦掉')}</Button><Button kind="quiet" onClick={() => (sure.value = false)}>{t('算了')}</Button></span>
          : <Button kind="quiet" onClick={() => (sure.value = true)}>{t('从头记')}</Button>)}
      </footer>
    </Sheet>
  );
}
