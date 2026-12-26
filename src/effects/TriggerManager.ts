import type { EffectDef, Side, Trigger } from '../cards/Card';
import type { Battle, EffectContext } from '../engine/Battle';
import type { GameEvent, GameEventType } from '../engine/EventBus';
import { allUnits, locate, type PlayerId, type Unit } from '../engine/GameState';
import { ghosts } from '../engine/mutations';

interface Rule {
  trigger: Trigger;
  /** self：事件的主角自己；board：場上每個單位都聽得到，用 scope 過濾 */
  who: 'source' | 'target' | 'board';
  scope: Side;
}
/** 遊戲事件 → 卡牌觸發。一個事件可以對應好幾種觸發。 */
const RULES: Partial<Record<GameEventType, Rule[]>> = {
  ATTACK: [{ trigger: 'ON_ATTACK', who: 'source', scope: 'friendly' }, { trigger: 'ON_DEFEND', who: 'target', scope: 'friendly' }],
  DEATH: [{ trigger: 'ON_DEATH', who: 'source', scope: 'friendly' }, { trigger: 'ON_UNIT_DESTROYED', who: 'board', scope: 'any' }],
  MOVE: [{ trigger: 'ON_MOVE', who: 'source', scope: 'friendly' }],
  DAMAGE: [{ trigger: 'ON_DAMAGE', who: 'target', scope: 'friendly' }],
  TURN_START: [{ trigger: 'ON_TURN_START', who: 'board', scope: 'friendly' }],
  TURN_END: [{ trigger: 'ON_TURN_END', who: 'board', scope: 'friendly' }],
  ORDER: [{ trigger: 'ON_ORDER_PLAYED', who: 'board', scope: 'friendly' }],
  FRONT_CAPTURED: [{ trigger: 'ON_FRONTLINE_CAPTURE', who: 'board', scope: 'friendly' }],
};

export interface Pending { effect: EffectDef; index: number; ctx: EffectContext; seq: number }

/** 聽事件、把符合的效果排進佇列。順序：priority 大的先，其次照觸發先後（回合玩家的單位先登記）。 */
export class TriggerManager {
  private queue: Pending[] = [];
  private seq = 0;
  /** 目前正在執行的效果深度；新觸發的深度 = 它 + 1 */
  depth = 0;
  constructor(private readonly b: Battle) {
    b.bus.subscribe((e) => this.onEvent(e));
  }
  next(): Pending | undefined {
    if (this.queue.length === 0) return undefined;
    this.queue.sort((x, y) => (y.effect.priority ?? 0) - (x.effect.priority ?? 0) || x.seq - y.seq);
    return this.queue.shift();
  }
  clear(): void { this.queue = []; }

  private onEvent(e: GameEvent): void {
    for (const r of RULES[e.type] ?? []) {
      if (e.type === 'DAMAGE' && !e.amount) continue;
      const units = r.who === 'source' ? this.unit(e.uid) : r.who === 'target' ? this.unit(e.target) : allUnits(this.b.s);
      for (const u of units) this.collect(u, r, e);
    }
  }
  private unit(ref: string | undefined): Unit[] {
    const u = ref === undefined ? undefined : (locate(this.b.s, ref)?.unit ?? ghosts.get(ref));
    return u ? [u] : [];
  }
  private collect(u: Unit, r: Rule, e: GameEvent): void {
    this.b.db.get(u.cardId).effects?.forEach((effect, index) => {
      if (effect.trigger !== r.trigger) return;
      if (r.who === 'board' && !inScope(effect.scope ?? r.scope, u.owner, e.player)) return;
      const ctx: EffectContext = { owner: u.owner, cardId: u.cardId, self: u, depth: this.depth + 1 };
      if (e.uid !== undefined) ctx.eventSource = e.uid;
      if (e.target !== undefined) ctx.eventTarget = e.target;
      this.queue.push({ effect, index, ctx, seq: this.seq++ });
    });
  }
}
const inScope = (scope: Side, owner: PlayerId, player: PlayerId): boolean =>
  scope === 'any' || (scope === 'friendly') === (owner === player);
