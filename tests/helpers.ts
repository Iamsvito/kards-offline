import { loadBuiltinCards } from '../src/cards/CardLoader';
import type { CardDef } from '../src/cards/Card';
import { CardDatabase } from '../src/cards/CardDatabase';
import { PRESET_DECKS } from '../src/deck/DeckBuilder';
import { EffectEngine } from '../src/effects/EffectEngine';
import { applyAction, createState, GameEngine, type MatchConfig } from '../src/engine/GameEngine';
import type { GameAction, GameState, PlayerId, Unit } from '../src/engine/GameState';
import { buildUnit, enterFront, enterSupport, makeCard } from '../src/engine/mutations';

export const core = loadBuiltinCards();
export const deckOf = (i: number) => { const d = PRESET_DECKS[i]; if (!d) throw new Error('no deck'); return { hq: d.hq, cards: d.cards }; };
export const config = (seed = 1, a = 0, b = 1, terrain = 'plains'): MatchConfig => ({ seed, terrain, decks: [deckOf(a), deckOf(b)], first: 0 });

/** 測試用的空白小卡，數值單純，不受平衡調整影響 */
export const mk = (id: string, over: Partial<CardDef> = {}): CardDef => ({
  id, name: id, nation: 'germany', type: 'infantry', cost: 1, rarity: 'common', set: 'test', status: 'TESTED', opCost: 1, attack: 2, defense: 3, ...over,
});
export const testCards: CardDef[] = [
  mk('inf'), mk('tank', { type: 'tank' }), mk('art', { type: 'artillery' }), mk('ftr', { type: 'fighter' }), mk('bmb', { type: 'bomber' }),
  mk('big', { attack: 9, defense: 9 }), mk('zero', { attack: 0 }),
  mk('guard', { keywords: { guard: 1 } }), mk('smoke', { keywords: { smoke: 1 } }), mk('armor', { keywords: { armor: 1 } }), mk('fury', { keywords: { fury: 1 } }),
  mk('blitz', { keywords: { blitz: 1 } }), mk('ambush', { keywords: { ambush: 1 } }), mk('air', { keywords: { airborne: 1 } }), mk('mob', { keywords: { mobilize: 1 } }),
  mk('bond', { keywords: { bond: 1 } }), mk('dig', { keywords: { entrench: 1 } }), mk('coop', { keywords: { coop: 1 } }), mk('other', { nation: 'japan' }),
];

/** 直接擺好局面：已經開打、輪到 0 號、雙方補給 10 */
export class Table {
  s: GameState;
  db: CardDatabase;
  constructor(extra: CardDef[] = [], terrain = 'plains') {
    this.db = core.with([...testCards, ...extra]);
    this.s = createState(config(7, 0, 1, terrain), this.db);
    this.s.phase = 'main'; this.s.turn = 5; this.s.active = 0;
    for (const p of this.s.players) { p.hand = []; p.kredit = 10; p.maxKredit = 10; p.mulliganed = true; }
  }
  private battle() { return new EffectEngine(this.s, this.db); }
  put(p: PlayerId, cardId: string, line: 'support' | 'front' = 'support'): Unit {
    const b = this.battle();
    const u = buildUnit(b, cardId, p, makeCard(b, cardId).uid);
    u.sick = false;
    if (line === 'front') enterFront(b, u); else enterSupport(b, u);
    return u;
  }
  hand(p: PlayerId, cardId: string): string { const c = makeCard(this.battle(), cardId); this.s.players[p].hand.push(c); return c.uid; }
  counter(p: PlayerId, cardId: string): void { this.s.players[p].hand.push({ ...makeCard(this.battle(), cardId), paid: 0 }); }
  /** 手上已經啟動的反制有幾張 */
  armed(p: PlayerId): number { return this.s.players[p].hand.filter((c) => c.paid !== undefined).length; }
  act(a: GameAction) { const r = applyAction(this.s, a, this.db); if (r.ok) this.s = r.state; return r; }
  /** 執行並要求成功 */
  do(a: GameAction) { const r = this.act(a); if (!r.ok) throw new Error(r.reason); return r; }
  unit(uid: string): Unit | undefined { return [...this.s.players[0].support, ...this.s.players[1].support, ...this.s.front.units].find((u) => u.uid === uid); }
}
export function newGame(cfg = config()): GameEngine {
  const g = new GameEngine(cfg, core);
  g.dispatch({ type: 'MULLIGAN', player: 0, uids: [] });
  g.dispatch({ type: 'MULLIGAN', player: 1, uids: [] });
  return g;
}
/** 用亂數（有種子）亂打一場，用來找崩潰和不變量 */
export function randomGame(cfg: MatchConfig, rnd: () => number, onStep?: (g: GameEngine) => void, db: CardDatabase = core): GameEngine {
  const g = new GameEngine(cfg, db);
  for (const p of [0, 1] as const) g.dispatch({ type: 'MULLIGAN', player: p, uids: g.state.players[p].hand.filter(() => rnd() < 0.3).map((c) => c.uid) });
  for (let i = 0; i < 6000 && g.state.phase !== 'ended'; i++) {
    const all = g.legalActions();
    const real = all.filter((a) => a.type !== 'END_TURN');
    const a = real.length && rnd() < 0.85 ? real[Math.floor(rnd() * real.length)] : all[all.length - 1];
    if (!a) throw new Error('沒有合法行動');
    const r = g.dispatch(a);
    if (!r.ok) throw new Error(`列出的合法行動被拒絕：${r.reason}`);
    onStep?.(g);
  }
  return g;
}
export const lcg = (seed: number) => { let x = seed >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; };
