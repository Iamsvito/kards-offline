import type { CardRules, Pool, SourceCard } from '../sync/types';

type Raw = Record<string, unknown>;
const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
/** 這些欄位有對應，其他的都進 extra */
const KNOWN = ['id', 'importId', 'name', 'names', 'nation', 'type', 'cost', 'opCost', 'attack', 'defense', 'rarity', 'set', 'pool', 'token', 'art', 'description', 'pendingText', 'keywords', 'effects', 'target', 'counter', 'flavor'];

/**
 * 遊戲自己的卡牌格式（工坊和圖鑑匯出的檔案）換成內部格式。
 * 形狀不對的值原樣留著，由 checkSourceCard 指出來，不在這裡猜。
 */
export function normalizeCatalogCard(raw: unknown): SourceCard {
  if (!isObj(raw)) throw new Error('卡牌資料不是物件');
  const text = (v: unknown): string => (v === undefined || v === null ? '' : (v as string)), orNull = <T,>(v: unknown): T | null => (v === undefined || v === null ? null : (v as T));
  const rules: CardRules = {};
  if (Array.isArray(raw.effects) && raw.effects.length) rules.effects = raw.effects as NonNullable<CardRules['effects']>;
  if (raw.target !== undefined) rules.target = raw.target as NonNullable<CardRules['target']>;
  if (raw.counter !== undefined) rules.counter = raw.counter as NonNullable<CardRules['counter']>;
  const extra = Object.fromEntries(Object.entries(raw).filter(([k]) => !KNOWN.includes(k)));
  // 看得懂的欄位但格式不對，也不能悄悄丟掉
  if (raw.effects !== undefined && !Array.isArray(raw.effects)) extra.effects = raw.effects;
  return {
    cardId: text(raw.id), importId: orNull(raw.importId), name: text(raw.name), names: (raw.names ?? {}) as Record<string, string>,
    nation: text(raw.nation), type: text(raw.type), cost: raw.cost as number,
    opCost: orNull(raw.opCost), attack: orNull(raw.attack), defense: orNull(raw.defense),
    rarity: text(raw.rarity), expansion: text(raw.set) || 'catalog',
    pool: raw.pool === undefined ? (raw.token === true ? 'derived' : 'active') : (raw.pool as Pool),
    image: orNull(raw.art), description: text(raw.description) || text(raw.pendingText),
    keywords: (raw.keywords ?? {}) as Record<string, number>,
    rules: Object.keys(rules).length ? rules : null, flavor: orNull(raw.flavor),
    extra,
  };
}
/** 作品包附的作品；一般卡牌檔沒有 */
export const mediaIn = (raw: unknown): unknown[] => (isObj(raw) && Array.isArray(raw.items) ? raw.items : []);
/** 檔案或回應裡的卡牌清單；作品包、圖鑑匯出和 { cards } 都是同一種寫法 */
export function cardsIn(raw: unknown, where: string): unknown[] {
  if (!isObj(raw) || !Array.isArray(raw.cards)) throw new Error(`${where}裡沒有 cards 清單`);
  return raw.cards;
}
