import type { CardDataProvider, CatalogPage } from '../../src/cards/providers/CardDataProvider';
import { normalizeCatalogCard } from '../../src/cards/providers/catalogFormat';
import { DB_SCHEMA, metaOf } from '../../src/cards/sync/cardDb';
import { BUILTIN_FX } from '../../src/media/builtin';
import type { CardDb, SourceCard } from '../../src/cards/sync/types';
import type { CardDbData } from '../../src/storage/CardDbStorage';

/** 測試用的自編卡，格式和工坊匯出的一樣 */
export const raw = (id: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, name: `測試${id}`, nation: 'germany', type: 'infantry', cost: 2, rarity: 'common', set: 'workshop', status: 'EFFECT_IMPLEMENTED', opCost: 1, attack: 2, defense: 2, ...over,
});
export const src = (id: string, over: Record<string, unknown> = {}): SourceCard => normalizeCatalogCard(raw(id, over));
export const dbOf = (version: number, ...cards: SourceCard[]): CardDb => ({ schemaVersion: DB_SCHEMA, version, cards, items: [] });
export const dataOf = (db: CardDb): CardDbData => ({ db, meta: metaOf(db, null, { id: 'test', name: '測試' }), history: { schemaVersion: 1, entries: [] } });
export class FakeProvider implements CardDataProvider {
  readonly id = 'fake'; readonly name = '假來源';
  constructor(private readonly pages: unknown[][], private readonly total: number | null = pages.flat().length) {}
  async fetchPage(p: number): Promise<CatalogPage> { return { items: this.pages[p - 1] ?? [], totalPages: this.pages.length, total: this.total }; }
  normalize = normalizeCatalogCard;
}
/** 假的網站：依序回應，每個項目是狀態碼或內容 */
export function fakeFetch(answers: Array<number | object | 'hang' | 'down'>): { fetch: typeof fetch; urls: string[] } {
  const urls: string[] = [];
  return { urls, fetch: (async (url: string, init?: RequestInit) => {
    urls.push(String(url));
    const a = answers.shift();
    if (a === undefined) throw new Error('沒有準備這次的回應');
    if (a === 'down') throw new TypeError('fetch failed');
    if (a === 'hang') return new Promise((_, no) => { init?.signal?.addEventListener('abort', () => no(new Error('aborted'))); });
    return typeof a === 'number' ? new Response('', { status: a, headers: a === 429 ? { 'retry-after': '7' } : {} }) : new Response(JSON.stringify(a));
  }) as unknown as typeof fetch };
}
export const fx = (id: string): Record<string, unknown> => ({ id, type: 'fx', name: '爆炸', updatedAt: 1, fx: { ...structuredClone(BUILTIN_FX[0] as { fx: object }).fx } });
