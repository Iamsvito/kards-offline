import { isUnitType } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { tryCounter } from '../effects/Countermeasures';
import { EffectEngine } from '../effects/EffectEngine';
import { legalActions, validateAction } from './ActionValidator';
import type { Battle } from './Battle';
import { resolveAttack } from './CombatResolver';
import type { GameEvent } from './EventBus';
import { cloneState, disarmed, plainCard, type GameAction, type GameState, type PlayerId, type PlayerState } from './GameState';
import { buildUnit, deployLine, placeUnit } from './mutations';
import { resolveMove } from './MovementResolver';
import { hashSeed, nextRandom, shuffle } from './rng';
import { getHq, RULES } from './rules';
import { cardCostOf } from './stats';
import { endTurn, mulligan } from './TurnManager';
import { concede } from './WinCondition';

export interface BattleDeck { hq: string; cards: Record<string, number> }
export interface MatchConfig { seed: number; terrain: string; decks: [BattleDeck, BattleDeck]; first?: PlayerId }
export interface ActionResult { ok: boolean; reason?: string; events: GameEvent[] }

export function createState(cfg: MatchConfig, db: CardDatabase): GameState {
  const h = { rng: hashSeed(cfg.seed, 1) };
  const first: PlayerId = cfg.first ?? (nextRandom(h) < 0.5 ? 0 : 1);
  let nextUid = 1;
  const make = (p: PlayerId): PlayerState => {
    const d = cfg.decks[p], hq = getHq(d.hq);
    // 代號先排序，同一副牌組不管存檔順序如何，同一個種子都會洗出同樣的牌
    const deck = Object.keys(d.cards).sort().flatMap((cardId) => {
      db.get(cardId);
      return Array.from({ length: d.cards[cardId] ?? 0 }, () => ({ uid: `c${nextUid++}`, cardId, costMod: 0 }));
    });
    shuffle(h, deck);
    const hand = deck.splice(0, (p === first ? RULES.firstHand : RULES.secondHand) + hq.openingCards);
    return {
      hqId: d.hq, hq: hq.defense, hqMax: hq.defense, deck, hand, discard: [], support: [], hqIndex: 0,
      kredit: 0, maxKredit: 0, fatigue: 0, morale: 0, mulliganed: false,
    };
  };
  const players: [PlayerState, PlayerState] = [make(0), make(1)];
  return {
    rulesVersion: RULES.version, rng: h.rng, nextUid, terrain: cfg.terrain, phase: 'mulligan', first, active: first, turn: 0,
    players, front: { owner: null, units: [] }, delayed: [], winner: null, endReason: null,
  };
}

function playCard(b: Battle, a: Extract<GameAction, { type: 'PLAY_CARD' }>): void {
  const pl = b.s.players[a.player];
  const index = pl.hand.findIndex((c) => c.uid === a.uid);
  const inst = pl.hand[index];
  if (!inst) return;
  const def = b.db.get(inst.cardId);
  if (def.type === 'countermeasure') {
    // 反制留在手上。打出一次是啟動，同一回合再打出一次是收回並退還補給。
    const paid = inst.paid === undefined ? cardCostOf(b, a.player, inst) : undefined;
    pl.kredit -= paid ?? -(inst.paid ?? 0);
    pl.hand[index] = paid === undefined ? disarmed(inst) : { ...inst, paid };
    b.bus.emit({ type: paid === undefined ? 'COUNTER_UNSET' : 'COUNTER_SET', player: a.player, cardId: inst.cardId });
    return;
  }
  pl.kredit -= cardCostOf(b, a.player, inst);
  pl.hand.splice(index, 1);
  const ctx = { owner: a.player, cardId: inst.cardId, depth: 0, ...(a.target !== undefined ? { chosen: a.target } : {}) };
  const effects = def.effects ?? [];
  const schedule = (): void => {
    for (const e of effects) if (e.trigger === 'DELAYED') {
      b.s.delayed.push({ owner: a.player, turns: e.delay ?? 1, cardId: inst.cardId, actions: e.actions });
      b.bus.emit({ type: 'DELAY_SET', player: a.player, cardId: inst.cardId, amount: e.delay ?? 1 });
    }
  };
  if (isUnitType(def.type)) {
    const u = buildUnit(b, inst.cardId, a.player, inst.uid);
    placeUnit(b, u, deployLine(b, a.player, u) ?? 'support', 'DEPLOY', a.at);
    for (const e of effects) if (e.trigger === 'ON_DEPLOY') b.runEffect(e, { ...ctx, self: u });
    schedule();
    tryCounter(b, { on: 'DEPLOY', actor: a.player, source: u.uid });
  } else {
    pl.discard.push(plainCard(inst));
    b.bus.emit({ type: 'ORDER', player: a.player, cardId: inst.cardId, ...(a.target !== undefined ? { target: a.target } : {}) });
    if (!tryCounter(b, { on: 'ORDER', actor: a.player })) {
      for (const e of effects) if (e.trigger === 'ON_PLAY') b.runEffect(e, ctx);
      schedule();
    }
  }
  b.drain();
}

/** 純函式：檢查並執行一個行動，回傳新的局面。原本的局面不會被改動。 */
export function applyAction(state: GameState, a: GameAction, db: CardDatabase): ActionResult & { state: GameState } {
  const reason = validateAction({ s: state, db }, a);
  if (reason) return { ok: false, reason, events: [], state };
  const s = cloneState(state);
  const b = new EffectEngine(s, db);
  switch (a.type) {
    case 'MULLIGAN': mulligan(b, a.player, a.uids); break;
    case 'PLAY_CARD': playCard(b, a); break;
    case 'MOVE': resolveMove(b, a.uid, a.at); break;
    case 'ATTACK': resolveAttack(b, a.uid, a.target); break;
    case 'END_TURN': endTurn(b); break;
    case 'CONCEDE': concede(b, a.player); break;
  }
  return { ok: true, events: b.bus.events, state: s };
}

/** 一場對局：持有局面、行動紀錄和事件紀錄。設定 + 行動紀錄就能重現整場。 */
export class GameEngine {
  state: GameState;
  readonly actions: GameAction[] = [];
  readonly events: GameEvent[] = [];
  constructor(readonly config: MatchConfig, readonly db: CardDatabase) { this.state = createState(config, db); }

  dispatch(a: GameAction): ActionResult {
    const r = applyAction(this.state, a, this.db);
    if (!r.ok) return { ok: false, events: [], ...(r.reason ? { reason: r.reason } : {}) };
    this.state = r.state;
    this.actions.push(a);
    this.events.push(...r.events);
    return { ok: true, events: r.events };
  }
  legalActions(p: PlayerId = this.state.active): GameAction[] { return legalActions({ s: this.state, db: this.db }, p); }

  /** 用設定和行動紀錄重建；紀錄裡有不合法的行動就丟出錯誤 */
  static replay(config: MatchConfig, actions: readonly GameAction[], db: CardDatabase): GameEngine {
    const g = new GameEngine(config, db);
    actions.forEach((a, i) => {
      const r = g.dispatch(a);
      if (!r.ok) throw new Error(`紀錄第 ${i + 1} 步無法重現：${r.reason ?? ''}`);
    });
    return g;
  }
}
