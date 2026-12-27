import type { CardDataProvider } from '../providers/CardDataProvider';
import { checkCards, DB_SCHEMA } from './cardDb';
import { diffCards, makeReport } from './diff';
import { pickMedia } from './media';
import type { CardDb, PackedItem, SourceCard, SyncReport } from './types';

export class SyncError extends Error {
  constructor(message: string, readonly problems: string[] = []) { super(message); }
}
export interface SyncOptions { now?: () => Date; onProgress?: (text: string) => void; /** 允許一次移除一半以上的卡 */ allowLargeRemoval?: boolean }
export interface SyncOutcome { changed: boolean; db: CardDb; report: SyncReport; notes: string[] }
const MAX_PAGES = 1000;

/** 抓資料、換格式、檢查、比對。這裡不寫任何檔案：全部通過才回傳新資料庫，由呼叫的地方整份換掉。 */
export class CardSyncService {
  constructor(private readonly provider: CardDataProvider, private readonly options: SyncOptions = {}) {}

  async fetchAll(): Promise<{ cards: SourceCard[]; items: PackedItem[]; notes: string[] }> {
    const p = this.provider, raws: unknown[] = [], media: unknown[] = [];
    let pages = 1, total: number | null = null;
    for (let page = 1; page <= pages; page++) {
      this.options.onProgress?.(`讀取第 ${page} 頁`);
      const r = await p.fetchPage(page);
      if (r.totalPages > MAX_PAGES) throw new SyncError(`來源說有 ${r.totalPages} 頁，超過上限`);
      if (total !== null && r.total !== null && r.total !== total) throw new SyncError('讀取途中來源的卡牌數變了，請稍後再試');
      pages = Math.max(1, r.totalPages); total = r.total ?? total;
      raws.push(...r.items); media.push(...(r.media ?? []));
    }
    if (total !== null && raws.length !== total) throw new SyncError(`來源說有 ${total} 張，實際只收到 ${raws.length} 張`);
    const cards: SourceCard[] = [], problems: string[] = [];
    for (const [i, raw] of raws.entries()) {
      const full = p.fetchCard && p.needsDetail?.(raw) ? await p.fetchCard(raw) : raw;
      try { cards.push(p.normalize(full)); } catch (e) { problems.push(`第 ${i + 1} 張：${e instanceof Error ? e.message : String(e)}`); }
    }
    const bad = checkCards(cards), picked = bad.length ? null : pickMedia(cards, media);
    problems.push(...bad, ...(picked?.problems ?? []));
    if (problems.length) throw new SyncError(`來源有 ${problems.length} 個問題，沒有更新`, problems);
    return { cards: cards.sort((a, b) => (a.cardId < b.cardId ? -1 : 1)), items: picked?.items ?? [], notes: picked?.notes ?? [] };
  }

  async run(current: CardDb): Promise<SyncOutcome> {
    const { cards, items, notes } = await this.fetchAll();
    this.options.onProgress?.('比對差異');
    const changes = diffCards(current, { cards, items }), changed = changes.length > 0;
    const removed = changes.filter((c) => c.kinds.includes('REMOVED_CARD')).length;
    // 來源壞掉時常常只回傳一部分，不能當成大家都被刪了
    if (!this.options.allowLargeRemoval && removed > 5 && removed * 2 > current.cards.length) throw new SyncError(`這次會移除 ${current.cards.length} 張裡的 ${removed} 張，來源可能有問題，沒有更新`);
    const db: CardDb = changed ? { schemaVersion: DB_SCHEMA, version: current.version + 1, cards, items } : current;
    const at = (this.options.now?.() ?? new Date()).toISOString();
    return { changed, db, notes, report: makeReport(current, db, changes, at, { id: this.provider.id, name: this.provider.name }, 'sync') };
  }
}
