import { existsSync } from 'node:fs';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CardDataProvider } from '../providers/CardDataProvider';
import { FolderProvider } from '../providers/FolderProvider';
import { jsonClient } from '../providers/http';
import { JsonCatalogProvider } from '../providers/JsonCatalogProvider';
import type { CardDatabase } from '../CardDatabase';
import { loadBuiltinCards } from '../CardLoader';
import { CardSyncService, SyncError } from './CardSyncService';
import { diffCards, makeReport } from './diff';
import { listVersions, readRepo, readVersion, writeRepo } from './files';
import { missingMechanics, toGameCards, type EffectMappings } from './gameCards';
import { CHANGE_NAMES, FIELD_NAMES } from './labels';
import type { SyncReport } from './types';

/** 用法見 scripts/sync-cards.mjs。回傳程式結束代碼。 */
export async function main(args: string[], root: string, env: NodeJS.ProcessEnv = process.env, log: (s: string) => void = console.log): Promise<number> {
  const dir = join(root, 'data/cards'), json = async (f: string): Promise<unknown> => JSON.parse(await readFile(join(root, f), 'utf8'));
  try {
    const core = loadBuiltinCards();
    const before = await readRepo(dir), rollback = args.includes('--rollback');
    let report: SyncReport, db = before.db, notes: string[] = [];
    if (rollback) {
      const wanted = Number(args[args.indexOf('--rollback') + 1] ?? NaN), v = Number.isInteger(wanted) ? wanted : (await listVersions(dir))[0];
      if (v === undefined) throw new SyncError('沒有舊版可以還原');
      const old = await readVersion(dir, v), source = { id: 'rollback', name: `還原到第 ${v} 版` };
      db = { ...old, version: before.db.version + 1 };
      report = makeReport(before.db, db, diffCards(before.db, old), new Date().toISOString(), source, 'rollback');
    } else {
      const r = await new CardSyncService(makeProvider(await json('data/sync/source.json'), root, core), { onProgress: log, allowLargeRemoval: args.includes('--allow-large-removal') }).run(before.db);
      ({ db, report, notes } = r);
    }
    const changed = report.changes.length > 0;
    const { mappings } = (await json('data/effects/mappings.json')) as { mappings: EffectMappings };
    const game = toGameCards(db.cards, mappings, core, db.items);
    const text = [...reportText(report), ...effectText(game), ...(notes.length ? ['', '### 提醒', '', ...notes.map((n) => `- ${md(n)}`)] : [])].join('\n');
    log(text);
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${text}\n`);
    if (!args.includes('--dry-run') && (changed || !existsSync(join(dir, 'cards.json')))) await writeRepo(dir, before, db, changed ? report : null);
    if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, `changed=${changed}\nversion=${db.version}\n`);
    return 0;
  } catch (e) {
    const lines = ['## 卡牌資料庫沒有更新', '', md(e instanceof Error ? e.message : String(e)), ...(e instanceof SyncError ? e.problems.slice(0, 50).map((p) => `- ${md(p)}`) : []), '', '原本的資料庫沒有變動。'];
    log(lines.join('\n'));
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
    return 1;
  }
}
export function makeProvider(raw: unknown, root: string, core: CardDatabase): CardDataProvider {
  const c = raw as { provider?: string; name?: string; path?: string; url?: string };
  if (c.provider === 'folder' && c.path) return new FolderProvider(c.name ?? c.path, join(root, c.path), core);
  if (c.provider === 'json-catalog' && c.url?.startsWith('https://')) return new JsonCatalogProvider(c.name ?? c.url, c.url, jsonClient({ minIntervalMs: 300 }));
  throw new SyncError('data/sync/source.json 的來源設定不對');
}
/** 卡名來自外部檔案，不能讓它變成報告裡的格式或連結 */
const md = (s: string): string => s.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>|#@]/g, (c) => `\\${c}`);
function reportText(r: SyncReport): string[] {
  const head = r.changes.length ? `第 ${r.from} 版 → 第 ${r.to} 版：新增 ${r.added}、修改 ${r.modified}、移除 ${r.removed}` : `沒有變動，仍是第 ${r.to} 版`;
  const rows = r.changes.slice(0, 200).map((c) => `- ${md(c.name)}（${md(c.cardId)}）：${c.kinds.map((k) => CHANGE_NAMES[k]).join('、')}${c.fields.map((f) => `；${FIELD_NAMES[f.field] ?? f.field} ${md(f.before)} → ${md(f.after)}`).join('')}`);
  return ['## 卡牌資料庫', '', head, '', `來源：${md(r.source.name)}。共 ${r.counts.total} 張（使用中 ${r.counts.active}、預備 ${r.counts.reserve}、衍生 ${r.counts.derived}）。`, '', ...rows, ...(r.changes.length > 200 ? [`- 還有 ${r.changes.length - 200} 張，見 sync-history.json`] : [])];
}
function effectText(game: ReturnType<typeof toGameCards>): string[] {
  const list = missingMechanics(game);
  return list.length ? ['', '### 還不能用的卡', '', ...list.slice(0, 50).map((m) => `- ${md(m.what)}：${m.cards} 張`)] : [];
}
