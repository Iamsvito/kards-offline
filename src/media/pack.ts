import type { CardDef } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { CARD_SCHEMA_VERSION, importCards, type ImportResult } from '../cards/CardLoader';
import { NONE, openTheme, THEME_ID, type LibraryItem, type Theme } from './types';
import { songIds } from './playlist';
import { whyBadItem } from './validate';

/** 作品包：卡牌加上它用到的圖、聲音、音樂、特效和樣式，全部在一個 JSON 檔裡。 */
export const PACK_FORMAT = 'paper-generals-pack', PACK_VERSION = 1;
export interface Pack { format: string; version: number; name: string; schemaVersion: number; cards: CardDef[]; items: unknown[] }

export function toBase64(b: ArrayBuffer): string {
  const u = new Uint8Array(b), parts: string[] = [];
  for (let i = 0; i < u.length; i += 0x8000) parts.push(String.fromCharCode(...u.subarray(i, i + 0x8000)));
  return btoa(parts.join(''));
}
export const fromBase64 = (s: string): ArrayBuffer => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

const body = (i: LibraryItem): unknown => (i as unknown as Record<string, unknown>)[i.type];
/** 只有聲音檔和音樂檔帶二進位資料，其他作品原樣寫出 */
function pack(i: LibraryItem): unknown {
  const b = body(i);
  return typeof b === 'object' && b !== null && 'data' in b && b.data instanceof ArrayBuffer ? { ...i, [i.type]: { ...b, data: toBase64(b.data) } } : i;
}
export function unpackItem(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const r = raw as Record<string, unknown>, key = r.type === 'sound' || r.type === 'music' ? r.type : null, b = key ? r[key] : null;
  if (!key || typeof b !== 'object' || b === null || !('data' in b) || typeof b.data !== 'string') return raw;
  try { return { ...r, [key]: { ...b, data: fromBase64(b.data) } }; } catch { return { ...r, [key]: { ...b, data: null } }; }
}
export const cardRefs = (c: Pick<CardDef, 'look'>): string[] => [c.look?.style, ...Object.values(c.look?.sounds ?? {}), ...Object.values(c.look?.fx ?? {})].filter((x): x is string => x !== undefined && x !== NONE);
export const themeRefs = (t: Theme): string[] => [t.style, ...Object.values(t.music).flatMap(songIds), ...Object.values(t.sounds), ...Object.values(t.fx), ...Object.values(t.screens)].filter((x): x is string => typeof x === 'string' && x !== NONE);

/** all 是整個作品庫；不給 all 就只帶這些卡用到的作品 */
export function buildPack(name: string, cards: CardDef[], library: LibraryItem[], all: boolean): Pack {
  const need = new Set(cards.flatMap(cardRefs));
  return { format: PACK_FORMAT, version: PACK_VERSION, name, schemaVersion: CARD_SCHEMA_VERSION, cards, items: library.filter((i) => all || need.has(i.id)).map(pack) };
}
export interface PackImport extends ImportResult { items: LibraryItem[]; theme: Theme | null }
export const isPack = (raw: unknown): raw is Pack => typeof raw === 'object' && raw !== null && (raw as Partial<Pack>).format === PACK_FORMAT;

/** 逐件檢查，好的收下，壞的列出原因。主題不會自動套用，由玩家決定。 */
export function readPack(raw: Pack, base: CardDatabase): PackImport {
  if (raw.version !== PACK_VERSION) return { cards: [], items: [], theme: null, notes: [], errors: [`只支援作品包版本 ${PACK_VERSION}，這個檔案是 ${String(raw.version)}`] };
  const cards = Array.isArray(raw.cards) ? importCards(raw.cards, raw.schemaVersion, base) : { cards: [], errors: ['作品包裡沒有卡牌清單'], notes: [] };
  const items: LibraryItem[] = [], errors = [...cards.errors], seen = new Set<string>();
  let theme: Theme | null = null;
  for (const x of Array.isArray(raw.items) ? raw.items : []) {
    const item = unpackItem(x) as LibraryItem, label = typeof item?.name === 'string' && item.name ? item.name.slice(0, 24) : '沒有名稱的作品';
    const why = whyBadItem(item) ?? (seen.has(item.id) ? '代號重複' : null);
    if (why) { errors.push(`作品「${label}」沒有匯入：${why}`); continue; }
    seen.add(item.id);
    if (item.id === THEME_ID && item.type === 'theme') theme = openTheme(item.theme); else items.push(item);
  }
  return { cards: cards.cards, items, theme, errors, notes: cards.notes };
}
