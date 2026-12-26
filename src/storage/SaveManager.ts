import type { Difficulty } from '../ai/AIController';
import type { CardDef } from '../cards/Card';
import { customCardsOf } from '../cards/links';
import type { CardDatabase } from '../cards/CardDatabase';
import type { Deck } from '../deck/DeckValidator';
import { GameEngine, type MatchConfig } from '../engine/GameEngine';
import type { GameAction, GameState } from '../engine/GameState';
import { HQS, RULES, TERRAINS } from '../engine/rules';
import type { Store } from './Database';

export const SAVE_VERSION = 2;
/** remote 是連線的另一位玩家 */
export type Seat = 'human' | 'remote' | Difficulty;
export type Mode = 'training' | 'custom' | 'decktest' | 'online';
export const MODE_NAMES: Record<Mode, string> = { training: '訓練', custom: '自訂對戰', decktest: '牌組測試', online: '連線對打' };

export interface MatchMeta { mode: Mode; names: [string, string]; seats: [Seat, Seat]; startedAt: number }
/** 對局存檔：只存設定和行動，局面一律重播出來 */
export interface MatchRecord {
  id: string;
  saveVersion: number;
  /** 卡牌和規則資料的指紋；不同就代表遊戲更新過，結果可能不一樣 */
  dataHash: string;
  config: MatchConfig;
  actions: GameAction[];
  /** 這場用到的匯入卡，跟著存檔走，之後刪掉卡也能重播 */
  customCards: CardDef[];
  meta: MatchMeta;
  result: { winner: GameState['winner']; reason: GameState['endReason']; turns: number } | null;
}

const cyrb = (s: string): string => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
export const dataHash = (core: CardDatabase): string => cyrb(JSON.stringify([RULES, TERRAINS, HQS, core.all()]));

/** 舊存檔升級。版本 1 沒有 customCards 和 result。 */
export function migrateMatch(raw: unknown): MatchRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = { ...(raw as Partial<MatchRecord>) };
  if (r.saveVersion === 1) { r.customCards ??= []; r.result ??= null; r.saveVersion = 2; }
  if (r.saveVersion !== SAVE_VERSION || !r.config || !Array.isArray(r.actions) || !r.meta || !r.id) return null;
  return r as MatchRecord;
}
export interface Restored { engine: GameEngine; dropped: number; changed: boolean }
/** 重建對局。紀錄壞掉時，救回到最後一個還能執行的行動。 */
export function restore(r: MatchRecord, core: CardDatabase): Restored | null {
  try {
    const engine = new GameEngine(r.config, core.with(r.customCards));
    let used = 0;
    for (const a of r.actions) {
      try { if (!engine.dispatch(a).ok) break; } catch { break; }
      used++;
    }
    return { engine, dropped: r.actions.length - used, changed: r.dataHash !== dataHash(core) };
  } catch { return null; }
}

const CURRENT = 'current', BACKUP = 'backup', MAX_REPLAYS = 50;
export class SaveManager {
  private previous: MatchRecord | null = null;
  constructor(readonly store: Store, private readonly core: CardDatabase) {}

  record(engine: GameEngine, meta: MatchMeta, id = CURRENT): MatchRecord {
    // 會叫出來的自製卡也要一起存，不然重播時會找不到
    const used = engine.config.decks.flatMap((d) => customCardsOf(d, engine.db, this.core));
    const s = engine.state;
    return {
      id, saveVersion: SAVE_VERSION, dataHash: dataHash(this.core), config: engine.config, actions: [...engine.actions],
      customCards: [...new Map(used.map((c) => [c.id, c])).values()], meta,
      result: s.phase === 'ended' ? { winner: s.winner, reason: s.endReason, turns: s.turn } : null,
    };
  }
  /** 存進行中的對局；上一份留作備份，寫到一半當掉也救得回來 */
  async saveCurrent(engine: GameEngine, meta: MatchMeta): Promise<void> {
    // 上一份留在記憶體裡，不用先讀資料庫：行動當下就開始寫入，馬上關掉頁面也不會漏掉最後一步
    const prev = this.previous, next = this.record(engine, meta);
    this.previous = next;
    await this.store.putMany('matches', prev ? [{ ...prev, id: BACKUP }, next] : [next]);
  }
  async loadCurrent(): Promise<{ record: MatchRecord; restored: Restored } | null> {
    for (const id of [CURRENT, BACKUP]) {
      const record = migrateMatch(await this.store.get('matches', id));
      if (!record || record.result) continue;
      const restored = restore(record, this.core);
      if (restored && (restored.engine.actions.length > 0 || record.actions.length === 0)) { this.previous = record; return { record, restored }; }
    }
    return null;
  }
  async clearCurrent(): Promise<void> { this.previous = null; await this.store.remove('matches', CURRENT); await this.store.remove('matches', BACKUP); }

  async saveReplay(engine: GameEngine, meta: MatchMeta): Promise<void> {
    await this.store.put('replays', this.record(engine, meta, `replay-${meta.startedAt}`));
    for (const old of (await this.listReplays()).slice(MAX_REPLAYS)) await this.store.remove('replays', old.id);
  }
  async listReplays(): Promise<MatchRecord[]> {
    return (await this.store.all('replays')).map(migrateMatch).filter((r) => r !== null).sort((a, b) => b.meta.startedAt - a.meta.startedAt);
  }
  listDecks(): Promise<Deck[]> { return this.store.all<Deck>('decks'); }
  saveDeck(d: Deck): Promise<void> { return this.store.put('decks', d); }
  deleteDeck(id: string): Promise<void> { return this.store.remove('decks', id); }
  listCards(): Promise<CardDef[]> { return this.store.all<CardDef>('cards'); }
  saveCards(cards: CardDef[]): Promise<void> { return this.store.putMany('cards', cards); }
  deleteCard(id: string): Promise<void> { return this.store.remove('cards', id); }
}
