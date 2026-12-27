import setFile from '../../data/rules/sets.json';
import type { CardType, ImplementationStatus, Rarity } from './Card';
export const TYPE_NAMES: Record<CardType, string> = {
  infantry: '步兵', tank: '坦克', artillery: '火砲', fighter: '戰鬥機', bomber: '轟炸機', order: '指令', countermeasure: '反制',
};
export const RARITY_NAMES: Record<Rarity, string> = { common: '普通', uncommon: '精良', rare: '稀有', legendary: '傳奇' };
export const STATUS_NAMES: Record<ImplementationStatus, string> = {
  DATA_READY: '只有資料，效果未完成', EFFECT_IMPLEMENTED: '效果可執行', TESTED: '通過自動測試', VERIFIED: '人工確認過',
};
const SET_NAMES = new Map(setFile.sets.map((s) => [s.id, s.name]));
/** 系列名稱在 data/rules/sets.json；沒登記的（例如匯入的卡自己寫的系列）直接顯示代號 */
export const setName = (id: string): string => SET_NAMES.get(id) ?? id;
/** 這些卡用到的系列：登記過的照檔案順序，其他排後面 */
export function setsOf(cards: Iterable<{ set: string }>): string[] {
  const used = new Set([...cards].map((c) => c.set)), known = [...SET_NAMES.keys()].filter((id) => used.has(id));
  return [...known, ...[...used].filter((id) => !SET_NAMES.has(id)).sort()];
}
