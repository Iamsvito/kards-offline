import { cardRefs, unpackItem } from '../../media/pack';
import type { LibraryItem } from '../../media/types';
import { isMediaRef, whyBadItem } from '../../media/validate';
import type { CardLook } from '../Card';
import { canonical } from './hash';
import type { PackedItem, SourceCard } from './types';

/** 所有作品加起來的上限，約 7 MB 的聲音。每台裝置都要下載，不能太大 */
export const MAX_MEDIA_CHARS = 10_000_000;
const own = (id: string): boolean => id.startsWith('u_');

/** 來源卡的外觀，只留得到作品的引用；has 說明自製作品在不在 */
export function lookOf(c: SourceCard, has: (id: string) => boolean): CardLook | undefined {
  const o = c.extra.look as CardLook | undefined, ok = (r: unknown): r is string => isMediaRef(r) && (!own(r) || has(r));
  if (typeof o !== 'object' || o === null) return undefined;
  const keep = (m: unknown): Record<string, string> => (typeof m === 'object' && m !== null ? Object.fromEntries(Object.entries(m).filter(([k, v]) => ['enter', 'attack', 'death'].includes(k) && ok(v))) : {});
  const sounds = keep(o.sounds), fx = keep(o.fx);
  const look: CardLook = { ...(ok(o.style) && o.style !== 'none' ? { style: o.style } : {}), ...(Object.keys(sounds).length ? { sounds } : {}), ...(Object.keys(fx).length ? { fx } : {}) };
  return Object.keys(look).length ? look : undefined;
}
/** 這張卡用到的自製作品代號 */
export const mediaRefs = (c: SourceCard): string[] => [...new Set(cardRefs({ look: lookOf(c, () => true) }).filter(own))].sort();

/** 從來源附的作品裡挑出卡牌用到的，逐件檢查。背景音樂和主題不屬於卡牌，不收。 */
export function pickMedia(cards: readonly SourceCard[], raw: readonly unknown[]): { items: PackedItem[]; problems: string[]; notes: string[] } {
  const need = new Map<string, string>(), found = new Map<string, PackedItem>(), problems: string[] = [], notes: string[] = [];
  for (const c of cards) for (const id of mediaRefs(c)) need.set(id, need.get(id) ?? c.name);
  for (const x of raw) {
    const i = x as PackedItem | null, id = i?.id;
    if (!i || typeof id !== 'string' || !need.has(id)) continue;
    const why = whyBadItem(unpackItem(i)), was = found.get(id);
    if (why) problems.push(`「${need.get(id)}」用到的作品「${String(i.name ?? id)}」：${why}`);
    else if (was && canonical({ ...was, updatedAt: 0 }) !== canonical({ ...i, updatedAt: 0 })) problems.push(`作品「${String(i.name)}」在兩個檔案裡的內容不同`);
    else found.set(id, i);
  }
  for (const [id, name] of need) if (!found.has(id) && !problems.length) notes.push(`「${name}」用到的作品 ${id} 不在檔案裡，會改用預設的樣子和聲音`);
  const items = [...found.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), size = JSON.stringify(items).length;
  if (size > MAX_MEDIA_CHARS) problems.push(`卡牌用到的音效、特效和樣式合計約 ${(size / 1_000_000).toFixed(1)} MB，上限 ${MAX_MEDIA_CHARS / 1_000_000} MB，請縮短或減少上傳的聲音檔`);
  return { items, problems, notes };
}
/** 存在資料庫裡的作品還原成遊戲能用的；壞掉的略過，那張卡會用預設 */
export const openMedia = (items: readonly PackedItem[]): LibraryItem[] => items.map((i) => unpackItem(i) as LibraryItem).filter((i) => whyBadItem(i) === null);
