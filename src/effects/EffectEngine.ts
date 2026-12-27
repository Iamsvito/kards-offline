import type { Condition, EffectAction, EffectDef } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import type { Battle, EffectContext } from '../engine/Battle';
import { EventBus } from '../engine/EventBus';
import { locate, other, unitsOf, type GameState, type PlayerId } from '../engine/GameState';
import { sweepDeaths } from '../engine/mutations';
import { RULES } from '../engine/rules';
import { checkHq } from '../engine/WinCondition';
import { getHandler } from './EffectRegistry';
import { resolveTargets } from './TargetSelector';
import { TriggerManager } from './TriggerManager';

export function conditionMet(s: GameState, owner: PlayerId, c: Condition | undefined): boolean {
  if (!c) return true;
  const p = s.players[owner];
  switch (c.type) {
    case 'CONTROLS_FRONT': return s.front.owner === owner;
    case 'ENEMY_CONTROLS_FRONT': return s.front.owner === other(owner);
    case 'FEWER_UNITS': return unitsOf(s, owner).length < unitsOf(s, other(owner)).length;
    case 'LOWER_HQ': return p.hq < s.players[other(owner)].hq;
    case 'HQ_AT_MOST': return p.hq <= c.amount;
    case 'FRIENDLY_UNITS_AT_LEAST': return unitsOf(s, owner).length >= c.amount;
    case 'MAX_KREDIT_AT_LEAST': return p.maxKredit >= c.amount;
    case 'HAND_AT_MOST': return p.hand.length <= c.amount;
  }
}

/** 執行效果、處理死亡、清空觸發佇列。實作 Battle 介面給各解算器使用。 */
export class EffectEngine implements Battle {
  readonly bus: EventBus;
  private readonly triggers: TriggerManager;
  private resolved = 0;
  constructor(readonly s: GameState, readonly db: CardDatabase) {
    this.bus = new EventBus(s);
    this.triggers = new TriggerManager(this);
  }
  runEffect(effect: EffectDef, ctx: EffectContext): void {
    if (conditionMet(this.s, ctx.owner, effect.condition)) this.runActions(effect.actions, ctx);
  }
  runActions(actions: EffectAction[], ctx: EffectContext): void {
    const outer = this.triggers.depth;
    this.triggers.depth = ctx.depth;
    for (const a of actions) {
      if (this.s.phase === 'ended') break;
      const { target } = a;
      getHandler(a.action).run(this, a, ctx, () => (target ? resolveTargets(this, target, ctx) : []));
      sweepDeaths(this);
      checkHq(this);
    }
    this.triggers.depth = outer;
  }
  drain(): void {
    for (let p = this.triggers.next(); p; p = this.triggers.next()) {
      if (this.s.phase === 'ended') { this.triggers.clear(); return; }
      if (this.resolved >= RULES.maxTriggersPerAction || p.ctx.depth > RULES.maxChainDepth) {
        // 防止無限連鎖：停止觸發並留下紀錄，不讓遊戲卡住
        this.bus.emit({ type: 'LOOP_GUARD', player: p.ctx.owner, cardId: p.ctx.cardId });
        this.triggers.clear();
        return;
      }
      const self = p.ctx.self;
      // 排隊時單位已經離場的話，只有死亡觸發還會發動
      if (self && p.effect.trigger !== 'ON_DEATH' && !locate(this.s, self.uid)) continue;
      if (!conditionMet(this.s, p.ctx.owner, p.effect.condition)) continue;
      if (p.effect.oncePerTurn && self) {
        if (self.used[p.index] === this.s.turn) continue;
        self.used[p.index] = this.s.turn;
      }
      this.resolved++;
      this.runActions(p.effect.actions, p.ctx);
    }
  }
}
