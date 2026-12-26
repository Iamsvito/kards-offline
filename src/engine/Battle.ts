import type { CardDatabase } from '../cards/CardDatabase';
import type { EventBus } from './EventBus';
import type { GameState, PlayerId, Ref } from './GameState';
import type { EffectAction, EffectDef } from '../cards/Card';
import type { Unit } from './GameState';

/** 唯讀查詢需要的東西：局面 + 卡牌資料 */
export interface View { s: GameState; db: CardDatabase }

export interface EffectContext {
  owner: PlayerId;
  cardId: string;
  /** 發動效果的單位；死亡觸發時是死亡當下的快照 */
  self?: Unit;
  chosen?: Ref;
  eventSource?: Ref;
  eventTarget?: Ref;
  depth: number;
  /** 反制用：把 cancelled 設成 true 會取消原本的行動 */
  interrupt?: { cancelled: boolean };
}

/** 執行一次行動時的工作環境。解算器之間只透過它互相呼叫。 */
export interface Battle extends View {
  bus: EventBus;
  /** 直接執行一個效果，結束後處理死亡 */
  runEffect(effect: EffectDef, ctx: EffectContext): void;
  runActions(actions: EffectAction[], ctx: EffectContext): void;
  /** 處理排隊中的觸發效果，直到清空 */
  drain(): void;
}
