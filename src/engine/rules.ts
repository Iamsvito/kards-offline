import rulesJson from '../../data/rules/rules.json';
import terrainsJson from '../../data/rules/terrains.json';
import hqsJson from '../../data/rules/hqs.json';
import type { KeywordId, Rarity, UnitType } from '../cards/Card';

export interface Rules {
  version: number; hqDefense: number; kreditMax: number; handMax: number; supportUnitSlots: number; frontSlots: number;
  firstHand: number; secondHand: number; firstPlayerDrawsOnTurnOne: boolean; deckSize: number; allyMax: number;
  copyLimit: Record<Rarity, number>; turnLimit: number; maxTriggersPerAction: number; maxChainDepth: number;
}
export interface TerrainDef {
  id: string; name: string; text: string;
  mods: {
    opCost?: Partial<Record<UnitType, number>>;
    attack?: Partial<Record<UnitType, number>>;
    frontArmor?: Partial<Record<UnitType, number>>;
    deployKeyword?: Partial<Record<UnitType, KeywordId>>;
    frontKredit?: number;
  };
}
export interface HqDef { id: string; nation: string; name: string; defense: number; openingCards: number }

export const RULES: Rules = rulesJson;
export const TERRAINS = terrainsJson.terrains as TerrainDef[];
/** 一般對戰用的地形，沒有任何效果 */
export const DEFAULT_TERRAIN = 'plains';
export const HQS: HqDef[] = hqsJson.hqs;

export function getTerrain(id: string): TerrainDef {
  const t = TERRAINS.find((x) => x.id === id);
  if (!t) throw new Error(`未知的地形：${id}`);
  return t;
}
export function getHq(id: string): HqDef {
  const h = HQS.find((x) => x.id === id);
  if (!h) throw new Error(`未知的總部：${id}`);
  return h;
}
