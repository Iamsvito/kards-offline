import type { View } from '../../engine/Battle';
import type { GameAction, PlayerId } from '../../engine/GameState';

/** 策略只看得到信念局面，回傳一個合法行動 */
export interface StrategyInput { v: View; me: PlayerId; rnd: () => number; hiddenCounters: number }
export type Strategy = (x: StrategyInput) => GameAction;
