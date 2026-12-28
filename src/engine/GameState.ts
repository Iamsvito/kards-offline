import type { EffectAction, KeywordMap, LineName, UnitType } from '../cards/Card';

export type PlayerId = 0 | 1;
export const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0);

/** 目標代號：單位用 uid（例如 "c12"），總部用 "hq0" / "hq1" */
export type Ref = string;
export const hqRef = (p: PlayerId): Ref => `hq${p}`;
export const hqOwner = (r: Ref): PlayerId | null => (r === 'hq0' ? 0 : r === 'hq1' ? 1 : null);

/** 牌的實體是不可變的：要改費用就換一個新物件，這樣複製局面時可以共用 */
export interface CardInstance {
  readonly uid: string; readonly cardId: string; readonly costMod: number;
  /** 反制已經啟動，付了多少補給。沒有這個欄位就是沒啟動。 */
  readonly paid?: number;
}
export const disarmed = (c: CardInstance): CardInstance => ({ uid: c.uid, cardId: c.cardId, costMod: c.costMod });
/** 進棄牌堆或離開手牌時，費用調整和啟動狀態都清掉 */
export const plainCard = (c: CardInstance): CardInstance => ({ uid: c.uid, cardId: c.cardId, costMod: 0 });

export interface Unit {
  uid: string;
  cardId: string;
  owner: PlayerId;
  type: UnitType;
  nation: string;
  attack: number;
  tempAttack: number;
  maxDefense: number;
  damage: number;
  opCost: number;
  keywords: KeywordMap;
  /** 剛部署、這回合還不能行動 */
  sick: boolean;
  moved: boolean;
  attacks: number;
  /** 被壓制到第幾個回合（含）；0 代表沒有 */
  pinned: number;
  /** 上一次用掉伏擊的回合 */
  ambushTurn: number;
  entrenched: boolean;
  /** 已經用掉的「每回合一次」：效果序號 → 回合數 */
  used: Record<number, number>;
}

export interface PlayerState {
  hqId: string;
  hq: number;
  hqMax: number;
  deck: CardInstance[];
  hand: CardInstance[];
  discard: CardInstance[];
  /** 由左到右 */
  support: Unit[];
  /** 總部左邊有幾個單位 */
  hqIndex: number;
  kredit: number;
  maxKredit: number;
  fatigue: number;
  /** 這場對戰已經觸發過幾次士氣傷害；下一次的傷害是這個數字加 1 */
  morale: number;
  mulliganed: boolean;
}

/**
 * 對手看得到的補給。啟動反制不會讓對手知道，所以把花在反制上的補給加回去。
 */
export const publicKredit = (p: PlayerState): number => p.kredit + p.hand.reduce((n, c) => n + (c.paid ?? 0), 0);

export interface DelayedEffect { owner: PlayerId; turns: number; cardId: string; actions: EffectAction[] }

export interface GameState {
  rulesVersion: number;
  rng: number;
  nextUid: number;
  terrain: string;
  phase: 'mulligan' | 'main' | 'ended';
  first: PlayerId;
  active: PlayerId;
  /** 從 1 開始，每換一次手 +1 */
  turn: number;
  players: [PlayerState, PlayerState];
  front: { owner: PlayerId | null; units: Unit[] };
  delayed: DelayedEffect[];
  winner: PlayerId | 'draw' | null;
  endReason: 'hq' | 'concede' | 'turnLimit' | null;
}

/** at 是放在線上的位置（見 placement.ts）；沒寫就放最右邊，舊版的紀錄都沒有這個欄位 */
export type GameAction =
  | { type: 'MULLIGAN'; player: PlayerId; uids: string[] }
  | { type: 'PLAY_CARD'; player: PlayerId; uid: string; target?: Ref; at?: number }
  | { type: 'MOVE'; player: PlayerId; uid: string; at?: number }
  | { type: 'ATTACK'; player: PlayerId; uid: string; target: Ref }
  | { type: 'END_TURN'; player: PlayerId }
  | { type: 'CONCEDE'; player: PlayerId };

export interface UnitLocation { unit: Unit; line: LineName; owner: PlayerId; index: number }

export function locate(s: GameState, uid: Ref): UnitLocation | null {
  for (const p of [0, 1] as const) {
    const index = s.players[p].support.findIndex((u) => u.uid === uid);
    const unit = s.players[p].support[index];
    if (unit) return { unit, line: 'support', owner: p, index };
  }
  const index = s.front.units.findIndex((u) => u.uid === uid);
  const unit = s.front.units[index];
  return unit ? { unit, line: 'front', owner: unit.owner, index } : null;
}
export function unitsOf(s: GameState, p: PlayerId): Unit[] {
  return s.front.owner === p ? [...s.players[p].support, ...s.front.units] : s.players[p].support;
}
export const allUnits = (s: GameState): Unit[] => [...unitsOf(s, s.active), ...unitsOf(s, other(s.active))];
export const isPinned = (s: GameState, u: Unit): boolean => u.pinned >= s.turn;
export const defenseOf = (u: Unit): number => u.maxDefense - u.damage;

const cloneUnit = (u: Unit): Unit => ({ ...u, keywords: { ...u.keywords }, used: { ...u.used } });
const clonePlayer = (p: PlayerState): PlayerState => ({
  ...p, deck: p.deck.slice(), hand: p.hand.slice(), discard: p.discard.slice(), support: p.support.map(cloneUnit),
});
/** 比 structuredClone 快很多，電腦對手每一步要複製上百次 */
export function cloneState(s: GameState): GameState {
  return {
    ...s, players: [clonePlayer(s.players[0]), clonePlayer(s.players[1])],
    front: { owner: s.front.owner, units: s.front.units.map(cloneUnit) }, delayed: s.delayed.map((d) => ({ ...d })),
  };
}
