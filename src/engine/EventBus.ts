import type { KeywordId } from '../cards/Card';
import type { GameState, PlayerId, Ref } from './GameState';

export type GameEventType =
  | 'GAME_START' | 'TURN_START' | 'TURN_END' | 'DRAW' | 'BURN' | 'FATIGUE' | 'MORALE' | 'DEPLOY' | 'SUMMON' | 'MOVE' | 'ATTACK' | 'DAMAGE'
  | 'HEAL' | 'STATS' | 'DEATH' | 'ORDER' | 'COUNTER_SET' | 'COUNTER_UNSET' | 'COUNTER_FIRED' | 'CANCELLED' | 'FRONT_CAPTURED' | 'KEYWORD_ADDED'
  | 'KEYWORD_REMOVED' | 'KREDIT' | 'TRANSFORM' | 'RETURN' | 'DISCARD' | 'COPY' | 'COST_REDUCED' | 'READY' | 'SUPPRESSED' | 'RETREAT' | 'DELAY_SET'
  | 'DELAY_FIRED' | 'LOOP_GUARD' | 'GAME_OVER';

export interface GameEvent {
  type: GameEventType;
  player: PlayerId;
  uid?: string;
  cardId?: string;
  target?: Ref;
  targetCardId?: string;
  amount?: number;
  attack?: number;
  defense?: number;
  keyword?: KeywordId;
  turn?: number;
}
type Listener = (e: GameEvent, s: GameState) => void;

/** 一次行動裡的事件匯流排：記錄事件給介面和戰報，同時通知觸發管理器。 */
export class EventBus {
  readonly events: GameEvent[] = [];
  private readonly listeners: Listener[] = [];
  constructor(private readonly state: GameState) {}
  subscribe(fn: Listener): void { this.listeners.push(fn); }
  emit(e: GameEvent): void {
    this.events.push({ ...e, turn: this.state.turn });
    for (const fn of this.listeners) fn(e, this.state);
  }
}
