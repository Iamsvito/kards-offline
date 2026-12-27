import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emptyDb, MAX_HISTORY, metaOf, readDb, readHistory, readMeta } from './cardDb';
import type { CardDb, CardDbMeta, SyncHistory, SyncReport } from './types';

/** 儲存庫裡的資料庫檔案。只在 Node 裡用。 */
export const MAX_VERSIONS = 10;
export interface RepoDb { db: CardDb; meta: CardDbMeta; history: SyncHistory }
const json = async (f: string): Promise<unknown> => JSON.parse(await readFile(f, 'utf8'));
const NO_SOURCE = { id: 'none', name: '還沒有同步過' };

export async function readRepo(dir: string): Promise<RepoDb> {
  if (!existsSync(join(dir, 'cards.json'))) { const db = emptyDb(); return { db, meta: metaOf(db, null, NO_SOURCE), history: { schemaVersion: db.schemaVersion, entries: [] } }; }
  const meta = readMeta(await json(join(dir, 'metadata.json')));
  return { meta, db: readDb(await json(join(dir, 'cards.json')), meta), history: readHistory(await json(join(dir, 'sync-history.json'))) };
}
/** 三個檔案先全部寫成暫存檔，都寫好了才一起換上去；舊版另外留一份 */
export async function writeRepo(dir: string, before: RepoDb, db: CardDb, report: SyncReport | null): Promise<void> {
  const versions = join(dir, 'versions');
  await mkdir(versions, { recursive: true });
  const files: Array<[string, unknown]> = [
    ['cards.json', db], ['metadata.json', metaOf(db, report, before.meta.source)],
    ['sync-history.json', { schemaVersion: before.history.schemaVersion, entries: [...(report ? [report] : []), ...before.history.entries].slice(0, MAX_HISTORY) }],
  ];
  if (report && before.db.version > 0) await writeFile(join(versions, `v${before.db.version}.json`), `${JSON.stringify(before.db, null, 1)}\n`);
  try {
    for (const [f, v] of files) await writeFile(join(dir, `${f}.tmp`), `${JSON.stringify(v, null, 1)}\n`);
    readDb(await json(join(dir, 'cards.json.tmp')), readMeta(await json(join(dir, 'metadata.json.tmp'))));
    for (const [f] of files) await rename(join(dir, `${f}.tmp`), join(dir, f));
  } finally { for (const [f] of files) await rm(join(dir, `${f}.tmp`), { force: true }); }
  for (const v of (await listVersions(dir)).slice(MAX_VERSIONS)) await rm(join(versions, `v${v}.json`));
}
/** 留著的舊版本，新的在前 */
export async function listVersions(dir: string): Promise<number[]> {
  const files = existsSync(join(dir, 'versions')) ? await readdir(join(dir, 'versions')) : [];
  return files.flatMap((f) => { const m = /^v(\d+)\.json$/.exec(f); return m ? [Number(m[1])] : []; }).sort((a, b) => b - a);
}
export const readVersion = async (dir: string, v: number): Promise<CardDb> => readDb(await json(join(dir, 'versions', `v${v}.json`)));
