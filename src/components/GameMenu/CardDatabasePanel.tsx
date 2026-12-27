import { useState } from 'react';
import { useCardDb } from '../../app/cardDbStore';
import { coreDb } from '../../app/store';
import { EFFECT_STATUSES, EFFECT_STATUS_NAMES, missingMechanics } from '../../cards/sync/gameCards';
import { CHANGE_NAMES, FIELD_NAMES } from '../../cards/sync/labels';
import type { SyncReport } from '../../cards/sync/types';

const time = (x: string | number | null): string => (x === null ? '還沒有' : new Date(x).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' }));
const summary = (r: SyncReport): string => `新增 ${r.added}、修改 ${r.modified}、移除 ${r.removed}`;
const STATUS = { idle: '待命', checking: '檢查中', syncing: '同步中', done: '完成', error: '失敗' } as const;

function Changes({ report }: { report: SyncReport }) {
  if (!report.changes.length) return <p className="muted">內容沒有不同。</p>;
  return <ul className="db-changes">{report.changes.map((c) => <li key={c.cardId}><b>{c.name}</b> {c.kinds.map((k) => <span key={k} className="tag">{CHANGE_NAMES[k]}</span>)}{c.fields.map((f) => <small key={f.field}>{FIELD_NAMES[f.field] ?? f.field}：{f.before} → {f.after}</small>)}</li>)}</ul>;
}
export function CardDatabasePanel() {
  const { meta, report, history, versions, lastChecked, available, status, message, gameCards, sync, restore } = useCardDb();
  const [open, setOpen] = useState<'history' | 'changes' | null>(null), [asking, setAsking] = useState(false);
  const busy = status === 'checking' || status === 'syncing', older = versions.find((v) => v < meta.version);
  // 剛裝好遊戲時沒有自己的比較紀錄，就用資料庫附的最新一筆
  const latest = report ?? history.find((h) => h.to === meta.version) ?? null, missing = missingMechanics(gameCards);
  const toggle = (x: 'history' | 'changes'): void => setOpen(open === x ? null : x);
  const rows: Array<[string, string | number]> = [
    ['版本', `第 ${meta.version} 版`], ['資料更新時間', time(meta.syncedAt)], ['上次檢查', time(lastChecked)], ['來源', meta.source.name],
    ['內建卡', coreDb.all().length], ['同步來的卡', meta.counts.total], ['使用中', meta.counts.active], ['預備', meta.counts.reserve], ['新增', latest?.added ?? 0], ['修改', latest?.modified ?? 0], ['狀態', available !== null && !busy ? `有新版（第 ${available} 版）` : STATUS[status]],
  ];
  return (
    <section className="card-db" aria-label="卡牌資料庫">
      <h2>卡牌資料庫</h2>
      <p className="muted">內建卡跟著遊戲更新。這裡同步的是放在 GitHub 卡牌目錄裡的卡。</p>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {busy && <progress aria-label="同步進度" />}
      {message && <p role="status" className={status === 'error' ? 'warn' : ''}>{message}</p>}
      <div className="row">
        <button type="button" className="primary" disabled={busy} onClick={() => void sync()}>立即同步</button>
        <button type="button" aria-expanded={open === 'history'} onClick={() => toggle('history')}>更新紀錄</button>
        <button type="button" aria-expanded={open === 'changes'} onClick={() => toggle('changes')}>查看變更</button>
        <button type="button" className={asking ? 'danger' : ''} disabled={busy || older === undefined} onClick={() => { if (!asking) { setAsking(true); return; } setAsking(false); void restore(); }}>{asking ? `確定換回第 ${older} 版` : '還原上一版'}</button>
      </div>
      {open === 'changes' && (latest ? <Changes report={latest} /> : <p className="muted">還沒有同步過。</p>)}
      {open === 'history' && (history.length || versions.length > 1 ? <>
        <ul className="db-changes">{history.map((h) => <li key={h.to}><b>第 {h.to} 版</b> {time(h.at)}<small>{h.reason === 'rollback' ? h.source.name : summary(h)}</small></li>)}</ul>
        {versions.length > 1 && <div className="row"><span className="muted">這台裝置留著的版本</span>{versions.map((v) => <button type="button" key={v} disabled={busy || v === meta.version} onClick={() => void restore(v)}>{v === meta.version ? `第 ${v} 版（使用中）` : `換到第 ${v} 版`}</button>)}</div>}
      </> : <p className="muted">還沒有更新紀錄。</p>)}
      {gameCards.length > 0 && <p className="muted">{EFFECT_STATUSES.map((s) => [s, gameCards.filter((g) => g.status === s).length] as const).filter(([, n]) => n > 0).map(([s, n]) => `${EFFECT_STATUS_NAMES[s]} ${n} 張`).join('、')}</p>}
      {missing.length > 0 && <details><summary>還不能用的原因</summary><ul className="db-changes">{missing.map((m) => <li key={m.what}>{m.what}<small>{m.cards} 張</small></li>)}</ul></details>}
    </section>
  );
}
