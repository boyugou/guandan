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
      {!r.rounds[0] ? <p>{t('暂无战绩。打完一副后会显示在这里。')}</p> : (
        <>
          <div class="sums">
            <Of tally={r.matches} label={t('获胜场数')} />
            <Of tally={r.rounds} label={t('获胜副数')} />
            <div><b>{r.places[0]}</b><span>{t('头游')}<em>{share([r.rounds[0], r.places[0]])}</em></span></div>
            <div><b>{r.double}</b><span>{t('双下对手')}</span></div>
            <div><b>{r.doubled}</b><span>{t('被双下')}</span></div>
          </div>
          <table>
            <thead><tr><th>{t('玩家')}</th><th>{t('做队友时获胜')}</th><th>{t('做对手时获胜')}</th></tr></thead>
            <tbody>{rows.map((p) => <tr key={p.name}><th>{p.name}</th><Cell tally={p.with} /><Cell tally={p.against} /></tr>)}</tbody>
          </table>
        </>
      )}
      <footer>
        <p class="fine">{r.since ? t('从 {day} 开始记录。', { day: new Date(r.since).toLocaleDateString(LANGS[lang.value].html, { year: 'numeric', month: 'long', day: 'numeric' }) }) : ''}{t('只保存在本机，不会上传。由托管打完的一副不计入。')}</p>
        {r.rounds[0] > 0 && (sure.value
          ? <span><Button kind="danger" onClick={() => (forget(), (sure.value = false))}>{t('确认清除')}</Button><Button kind="quiet" onClick={() => (sure.value = false)}>{t('取消')}</Button></span>
          : <Button kind="quiet" onClick={() => (sure.value = true)}>{t('清除战绩')}</Button>)}
      </footer>
    </Sheet>
  );
}
