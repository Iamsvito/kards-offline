import type { CounterRequirement, EffectDef, TargetRequirement } from '../Card';

/** 同步資料庫的型別。這裡存的是「來源怎麼寫」，能不能在遊戲裡用由 gameCards.ts 決定。 */
export const POOLS = ['active', 'reserve', 'derived'] as const;
export type Pool = (typeof POOLS)[number];

/** 用遊戲自己的效果格式寫的規則 */
export interface CardRules { effects?: EffectDef[]; target?: TargetRequirement; counter?: CounterRequirement }

export interface SourceCard {
  cardId: string;
  importId: string | null;
  name: string;
  /** 各語言的名稱，例如 { "zh-Hant": "…", "en": "…" } */
  names: Record<string, string>;
  nation: string;
  type: string;
  cost: number;
  opCost: number | null;
  attack: number | null;
  defense: number | null;
  rarity: string;
  expansion: string;
  pool: Pool;
  image: string | null;
  description: string;
  keywords: Record<string, number>;
  rules: CardRules | null;
  flavor: string | null;
  /** 來源有、但我們沒有對應欄位的東西，原樣留著 */
  extra: Record<string, unknown>;
}

/** 卡牌用到的音效、特效和樣式，和作品包裡的寫法一樣（聲音檔用 base64） */
export interface PackedItem { id: string; type: string; name: string; [k: string]: unknown }
export interface CardDb { schemaVersion: number; version: number; cards: SourceCard[]; items: PackedItem[] }

export const CHANGE_KINDS = ['NEW_CARD', 'UPDATED_CARD', 'REMOVED_CARD', 'POOL_CHANGED', 'EXPANSION_CHANGED', 'EFFECT_DESCRIPTION_CHANGED', 'IMAGE_CHANGED'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
export interface FieldChange { field: string; before: string; after: string }
export interface CardChange { cardId: string; name: string; kinds: ChangeKind[]; fields: FieldChange[] }

export interface PoolCounts { total: number; active: number; reserve: number; derived: number }
export interface SyncReport {
  from: number;
  to: number;
  at: string;
  source: { id: string; name: string };
  /** sync 是從來源更新；rollback 是退回舊版 */
  reason: 'sync' | 'rollback';
  counts: PoolCounts;
  added: number;
  modified: number;
  removed: number;
  changes: CardChange[];
}
export interface CardDbMeta {
  schemaVersion: number;
  version: number;
  /** cards 的指紋，下載後要一致才會採用 */
  hash: string;
  /** items 的指紋 */
  itemsHash: string;
  syncedAt: string | null;
  source: { id: string; name: string };
  counts: PoolCounts;
  added: number;
  modified: number;
  removed: number;
}
export interface SyncHistory { schemaVersion: number; entries: SyncReport[] }
