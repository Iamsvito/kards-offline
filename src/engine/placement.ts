import type { LineName } from '../cards/Card';
import { hqRef, type GameState, type PlayerId, type Ref } from './GameState';
import { hasMechanic } from './keywords';

/**
 * 一條線上由左到右的位置。支援線的總部也佔一個位置，牌可以放在它左邊或右邊。
 * 位置 0 是最左邊；長度等於線上的東西數量時是最右邊。
 */
export const lineLength = (s: GameState, p: PlayerId, line: LineName): number =>
  line === 'front' ? s.front.units.length : s.players[p].support.length + 1;

/** 一條線由左到右的東西，支援線包含總部 */
export function lineOrder(s: GameState, p: PlayerId, line: LineName): Ref[] {
  if (line === 'front') return s.front.units.map((u) => u.uid);
  const row: Ref[] = s.players[p].support.map((u) => u.uid);
  row.splice(s.players[p].hqIndex, 0, hqRef(p));
  return row;
}
/** 守備單位的建議位置：支援線放在總部旁邊還沒有守備的那一側，前線放中間，一次保護兩邊 */
export function guardSlot(s: GameState, p: PlayerId, line: LineName): number {
  if (line === 'front') return Math.floor(s.front.units.length / 2);
  const { hqIndex, support } = s.players[p], left = support[hqIndex - 1];
  return left && hasMechanic(left, 'mustBeAttacked') ? hqIndex + 1 : hqIndex;
}
/** 沒有指定位置時的建議：支援線放在總部比較空的那一邊，前線放在最右邊 */
export function balancedSlot(s: GameState, p: PlayerId, line: LineName): number {
  if (line === 'front') return s.front.units.length;
  const { hqIndex, support } = s.players[p];
  return support.length - hqIndex <= hqIndex ? support.length + 1 : 0;
}
