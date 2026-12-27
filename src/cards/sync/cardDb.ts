import { fingerprint } from './hash';
import { POOLS, type CardDb, type CardDbMeta, type PackedItem, type PoolCounts, type SourceCard, type SyncHistory, type SyncReport } from './types';

export const DB_SCHEMA = 2;
export const MAX_HISTORY = 60;
type Raw = Record<string, unknown>;
export type MigrationStep = (db: Raw) => Raw;
/** 舊格式升級：鍵是舊版本，回傳下一版的內容。只能往後加，不能改舊的。 */
const STEPS: Record<number, MigrationStep> = {
  // 版本 2 多了卡牌用到的作品
  1: (db) => ({ ...db, items: [] }),
};

const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown, max: number, min = 0): boolean => typeof x === 'string' && x.length <= max && x.trim().length >= min;
const isInt = (x: unknown, lo: number, hi: number): boolean => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
const orNull = (x: unknown, ok: (v: unknown) => boolean): boolean => x === null || ok(x);

export function migrate(raw: unknown, steps: Record<number, MigrationStep> = STEPS, target = DB_SCHEMA): Raw {
  if (!isObj(raw) || !Number.isInteger(raw.schemaVersion)) throw new Error('卡牌資料庫的格式不對');
  let db = raw;
  while ((db.schemaVersion as number) < target) {
    const from = db.schemaVersion as number, step = steps[from];
    if (!step) throw new Error(`不知道怎麼把資料庫格式 ${from} 升級到 ${from + 1}`);
    db = { ...step(db), schemaVersion: from + 1 };
  }
  if (db.schemaVersion !== target) throw new Error(`資料庫格式 ${String(db.schemaVersion)} 比遊戲新，請先更新遊戲`);
  return db;
}

/** 檢查一張來源卡的形狀。國家、兵種不認得不算錯，那是「還不能用」，不是「資料壞了」。 */
export function checkSourceCard(c: unknown): string[] {
  if (!isObj(c)) return ['卡牌資料不是物件'];
  const e: string[] = [], need = (ok: boolean, msg: string): void => { if (!ok) e.push(msg); };
  need(isText(c.cardId, 80, 1), '缺少卡牌代號');
  need(orNull(c.importId, (v) => isText(v, 80)), '匯入代號不對');
  need(isText(c.name, 80, 1), '缺少名稱');
  need(isObj(c.names) && Object.values(c.names).every((v) => isText(v, 80)), '各語言名稱的格式不對');
  for (const [k, n] of [['nation', '國家'], ['type', '兵種'], ['rarity', '稀有度'], ['expansion', '系列']] as const) need(isText(c[k], 60, 1), `缺少${n}`);
  need(isInt(c.cost, 0, 99), '費用要是 0 到 99 的整數');
  need(orNull(c.opCost, (v) => isInt(v, 0, 99)), '行動費不對');
  need(orNull(c.attack, (v) => isInt(v, 0, 999)), '攻擊不對');
  need(orNull(c.defense, (v) => isInt(v, 0, 999)), '防禦不對');
  need((POOLS as readonly unknown[]).includes(c.pool), '卡池只能是 active、reserve 或 derived');
  need(orNull(c.image, (v) => isText(v, 3_000_000, 1)), '圖片不對');
  need(isText(c.description, 2000), '說明太長或格式不對');
  need(isObj(c.keywords) && Object.values(c.keywords).every((v) => isInt(v, 1, 99)), '關鍵字的格式不對');
  need(orNull(c.rules, isObj), '效果的格式不對');
  need(orNull(c.flavor, (v) => isText(v, 2000)), '介紹太長或格式不對');
  need(isObj(c.extra), '其他欄位的格式不對');
  return e;
}
export function duplicateIds(cards: readonly SourceCard[]): string[] {
  const seen = new Set<string>(), dup = new Set<string>();
  for (const c of cards) if (seen.has(c.cardId)) dup.add(c.cardId); else seen.add(c.cardId);
  return [...dup];
}
/** 整份檢查：任何一張有問題就整份不收 */
export function checkCards(cards: readonly SourceCard[]): string[] {
  return [
    ...cards.flatMap((c, i) => checkSourceCard(c).map((e) => `第 ${i + 1} 張「${String(c?.name || c?.cardId || '沒有名稱')}」：${e}`)),
    ...duplicateIds(cards).map((id) => `代號重複：${id}`),
  ];
}
/** 讀一份資料庫：升級、檢查；給了 meta 就連指紋一起比對。不合格就丟出錯誤。 */
export function readDb(raw: unknown, meta?: Pick<CardDbMeta, 'version' | 'hash' | 'itemsHash'>): CardDb {
  if (meta && isObj(raw) && (raw.version !== meta.version || fingerprint(raw.cards) !== meta.hash || fingerprint(raw.items ?? []) !== meta.itemsHash)) throw new Error('下載的卡牌資料不完整，和版本資訊對不上');
  const db = migrate(raw);
  if (!isInt(db.version, 0, 1e9) || !Array.isArray(db.cards) || !Array.isArray(db.items) || !db.items.every((i) => isObj(i) && typeof i.id === 'string')) throw new Error('卡牌資料庫的格式不對');
  const cards = db.cards as SourceCard[], bad = checkCards(cards);
  if (bad.length) throw new Error(`卡牌資料庫有 ${bad.length} 個問題：${bad.slice(0, 5).join('；')}`);
  return { schemaVersion: DB_SCHEMA, version: db.version as number, cards, items: db.items as PackedItem[] };
}
export function readMeta(raw: unknown): CardDbMeta {
  if (!isObj(raw) || !isInt(raw.version, 0, 1e9) || typeof raw.hash !== 'string' || !isObj(raw.source) || !isObj(raw.counts)) throw new Error('版本資訊的格式不對');
  if (raw.schemaVersion === 1) return { ...raw, schemaVersion: DB_SCHEMA, itemsHash: fingerprint([]) } as unknown as CardDbMeta;
  if (raw.schemaVersion !== DB_SCHEMA || typeof raw.itemsHash !== 'string') throw new Error(`資料庫格式 ${String(raw.schemaVersion)} 和這個版本的遊戲不合，請先更新遊戲`);
  return raw as unknown as CardDbMeta;
}
export function readHistory(raw: unknown): SyncHistory {
  if (!isObj(raw) || !Array.isArray(raw.entries) || !raw.entries.every((x) => isObj(x) && isInt(x.to, 0, 1e9) && typeof x.at === 'string' && Array.isArray(x.changes))) throw new Error('更新紀錄的格式不對');
  return { schemaVersion: DB_SCHEMA, entries: raw.entries as SyncReport[] };
}
export function countPools(cards: readonly SourceCard[]): PoolCounts {
  const n = (p: string): number => cards.filter((c) => c.pool === p).length;
  return { total: cards.length, active: n('active'), reserve: n('reserve'), derived: n('derived') };
}
export function metaOf(db: CardDb, r: SyncReport | null, source: CardDbMeta['source']): CardDbMeta {
  return {
    schemaVersion: DB_SCHEMA, version: db.version, hash: fingerprint(db.cards), itemsHash: fingerprint(db.items), syncedAt: r?.at ?? null, source: r?.source ?? source,
    counts: countPools(db.cards), added: r?.added ?? 0, modified: r?.modified ?? 0, removed: r?.removed ?? 0,
  };
}
export const emptyDb = (): CardDb => ({ schemaVersion: DB_SCHEMA, version: 0, cards: [], items: [] });
