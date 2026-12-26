import type { ActionName, EffectAction, EffectTarget } from '../cards/Card';
import type { Battle, EffectContext } from '../engine/Battle';
import type { Ref } from '../engine/GameState';
import { damageActions } from './effects/damage';
import { statActions } from './effects/stats';
import { cardActions } from './effects/cards';
import { unitActions } from './effects/units';
import { controlActions } from './effects/control';

export type Field = keyof Omit<EffectAction, 'action'>;
/** 一種效果動作：需要哪些欄位、可以配哪些目標、怎麼執行 */
export interface ActionHandler {
  required: Field[];
  optional?: Field[];
  /** 可用的目標種類；沒寫代表這個動作不吃 target */
  targets?: EffectTarget['kind'][];
  passive?: true;
  run(b: Battle, a: EffectAction, ctx: EffectContext, targets: () => Ref[]): void;
}
export type ActionTable = Partial<Record<ActionName, ActionHandler>>;

const table: ActionTable = { ...damageActions, ...statActions, ...cardActions, ...unitActions, ...controlActions };

/** 效果動作的登記表。卡牌 JSON 只能用這裡登記過的動作，不能帶程式碼。 */
export function getHandler(name: ActionName): ActionHandler {
  const h = table[name];
  if (!h) throw new Error(`未登記的效果動作：${name}`);
  return h;
}
export const findHandler = (name: string): ActionHandler | undefined => (Object.hasOwn(table, name) ? table[name as ActionName] : undefined);
