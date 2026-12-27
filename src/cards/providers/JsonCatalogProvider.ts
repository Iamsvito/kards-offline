import type { CardDataProvider, CatalogPage } from './CardDataProvider';
import { cardsIn, mediaIn, normalizeCatalogCard } from './catalogFormat';
import type { GetJson } from './http';

/**
 * 從網址讀卡牌目錄。回應是 { cards: [...], meta?: { total, total_pages } }，卡牌用遊戲自己的格式。
 * 分頁用 ?page= 和 ?limit=；沒有 meta 就當作只有一頁。
 * 清單裡標 "partial": true 的卡只有部分欄位，會再讀 <網址>/<代號>。
 */
export class JsonCatalogProvider implements CardDataProvider {
  readonly id = 'json-catalog';
  constructor(readonly name: string, private readonly url: string, private readonly get: GetJson, private readonly limit = 50) {}
  async fetchPage(page: number): Promise<CatalogPage> {
    const u = new URL(this.url);
    u.searchParams.set('page', String(page)); u.searchParams.set('limit', String(this.limit));
    const raw = await this.get(u.href), items = cardsIn(raw, '來源的回應');
    const meta = (raw as { meta?: { total?: unknown; total_pages?: unknown } }).meta;
    return { items, media: mediaIn(raw), totalPages: Number.isInteger(meta?.total_pages) ? (meta?.total_pages as number) : 1, total: Number.isInteger(meta?.total) ? (meta?.total as number) : null };
  }
  needsDetail(raw: unknown): boolean { return (raw as { partial?: unknown } | null)?.partial === true; }
  fetchCard(raw: unknown): Promise<unknown> {
    const u = new URL(this.url);
    u.pathname = `${u.pathname.replace(/\/$/, '')}/${encodeURIComponent(String((raw as { id?: unknown }).id))}`;
    return this.get(u.href);
  }
  normalize = normalizeCatalogCard;
}
