import data from '../../data/keywords/keywords.json';
import { KEYWORD_IDS, type KeywordId, type LineName } from '../cards/Card';
import type { GameState, PlayerId, Unit } from './GameState';
import { unitsOf } from './GameState';

export interface KeywordInfo { id: KeywordId; name: string; text: string; hasValue?: boolean }

/** 一個關鍵字能掛的規則點。引擎只呼叫這些掛點，不直接認得個別關鍵字。 */
export interface KeywordMechanic {
  actsOnDeploy?: true;
  maxAttacks?: number;
  /** 只減少戰鬥造成的傷害 */
  reduceDamage?: (value: number) => number;
  /** 不能被單位攻擊；指令和效果還是選得到、打得到 */
  unattackable?: true;
  lostOnAct?: true;
  lostOnDamage?: true;
  /** 只能在支援線上擁有，進到前線就失去 */
  supportOnly?: true;
  /** 不能和這個關鍵字同時存在 */
  excludes?: KeywordId;
  mustBeAttacked?: true;
  strikesFirst?: true;
  deployLine?: LineName;
  attackBonus?: (s: GameState, u: Unit) => number;
  /** 回傳要套用的能力值變化 */
  onEnterFront?: (u: Unit) => { attack: number; defense: number } | null;
  /** 自己的回合開始時沒滿足，總部就受到士氣傷害 */
  moraleMet?: (s: GameState, u: Unit) => boolean;
  onOwnTurnStart?: (u: Unit) => { attack: number; defense: number } | null;
}

export const MECHANICS: Record<KeywordId, KeywordMechanic> = {
  blitz: { actsOnDeploy: true },
  fury: { maxAttacks: 2 },
  guard: { mustBeAttacked: true },
  armor: { reduceDamage: (v) => v },
  smoke: { unattackable: true, lostOnAct: true, supportOnly: true, excludes: 'guard' },
  ambush: { strikesFirst: true },
  airborne: { deployLine: 'front' },
  mobilize: { onOwnTurnStart: () => ({ attack: 1, defense: 1 }), lostOnDamage: true },
  bond: {
    attackBonus: (s, u) => {
      const line = s.front.units.includes(u) ? s.front.units : unitsOf(s, u.owner).filter((x) => !s.front.units.includes(x));
      return line.some((x) => x !== u && x.nation === u.nation) ? 1 : 0;
    },
  },
  entrench: {
    onEnterFront: (u) => {
      if (u.entrenched) return null;
      u.entrenched = true;
      return { attack: 0, defense: 2 };
    },
  },
  coop: { moraleMet: (s, u) => unitsOf(s, u.owner).some((x) => x !== u && x.nation === u.nation) },
};

const INFO = new Map((data.keywords as KeywordInfo[]).map((k) => [k.id, k]));
for (const id of KEYWORD_IDS) if (!INFO.has(id)) throw new Error(`keywords.json 缺少關鍵字 ${id}`);

export const keywordInfo = (id: KeywordId): KeywordInfo => INFO.get(id) as KeywordInfo;
export const allKeywords = (): KeywordInfo[] => [...INFO.values()];
export const isKeyword = (id: string): id is KeywordId => (KEYWORD_IDS as readonly string[]).includes(id);

/** 逐一走過單位身上的關鍵字掛點 */
export function mechanicsOf(u: Unit): Array<{ id: KeywordId; value: number; m: KeywordMechanic }> {
  const out: Array<{ id: KeywordId; value: number; m: KeywordMechanic }> = [];
  for (const id in u.keywords) {
    const value = u.keywords[id as KeywordId];
    if (value) out.push({ id: id as KeywordId, value, m: MECHANICS[id as KeywordId] });
  }
  return out;
}
/** 這個單位現在會不會在自己的回合開始時造成士氣傷害 */
export const breaksMorale = (s: GameState, u: Unit): boolean => mechanicsOf(u).some((x) => x.m.moraleMet?.(s, u) === false);
/** 照現在的場面，這一方下次回合開始時總部會受到多少士氣傷害 */
export function moraleLoss(s: GameState, p: PlayerId): number {
  const n = unitsOf(s, p).filter((u) => breaksMorale(s, u)).length;
  return n * s.players[p].morale + (n * (n + 1)) / 2;
}
export const hasMechanic = (u: Unit, key: keyof KeywordMechanic): boolean => mechanicsOf(u).some((x) => x.m[key] !== undefined);
