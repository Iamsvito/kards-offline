import { isUnitType, type LineName } from '../../cards/Card';
import type { View } from '../../engine/Battle';
import { deployLineOf, playBlock, playChoices } from '../../engine/ActionValidator';
import { attackBlock, attackTargets, coversOf, coveredTargets, targetBlock } from '../../engine/CombatResolver';
import { hqOwner, locate, type GameAction, type PlayerId } from '../../engine/GameState';
import { moveBlock } from '../../engine/MovementResolver';

/** 目前選取的東西："hand:uid" 或 "unit:uid" */
export type Selection = string | null;
export const selUid = (s: Selection): string => s?.slice(s.indexOf(':') + 1) ?? '';

export interface Highlights { refs: Set<string>; support: boolean; front: boolean; hint: string; /** 打得到但被擋住的目標 → 被誰擋 */ covered: Map<string, Cover> }
export interface Cover { by: string; how: '守備' | '攔截' }
const NONE: Highlights = { refs: new Set(), covered: new Map(), support: false, front: false, hint: '' };

/** 選取之後，畫面上哪些地方可以點。全部問引擎，介面不自己判斷規則。 */
export function highlightsFor(v: View, me: PlayerId, sel: Selection): Highlights {
  if (!sel) return NONE;
  const uid = selUid(sel);
  if (sel.startsWith('hand:')) {
    const c = v.s.players[me].hand.find((x) => x.uid === uid);
    if (!c) return NONE;
    const block = playBlock(v, me, c);
    if (block) return { ...NONE, hint: block };
    if (c.paid !== undefined) return { ...NONE, support: true, front: true, hint: `已啟動。點戰場收回，退還 ${c.paid} 點補給` };
    const def = v.db.get(c.cardId), choices = playChoices(v, me, def);
    const line = isUnitType(def.type) ? deployLineOf(v, me, def) : null;
    if (choices.length) return { ...NONE, refs: new Set(choices), support: line === 'support', front: line === 'front', hint: '選一個目標' };
    return { ...NONE, support: line !== 'front', front: line !== 'support', hint: line ? '點要放的位置，或拖上去' : def.type === 'countermeasure' ? '點戰場啟動，只在對手下個回合有效' : '點戰場打出指令' };
  }
  const u = locate(v.s, uid)?.unit;
  if (!u || u.owner !== me) return NONE;
  const canMove = !moveBlock(v, u), cannotAttack = attackBlock(v, u);
  const refs = new Set(cannotAttack ? [] : attackTargets(v, u));
  const hint = refs.size && canMove ? '選攻擊目標，或移動' : refs.size ? '選攻擊目標' : canMove ? '點亮起的那條線移動' : (cannotAttack ?? moveBlock(v, u) ?? '現在沒有能打的目標');
  const covered = new Map(cannotAttack ? [] : coveredTargets(v, u).map((r) => [r, { by: v.db.get(coversOf(v.s, u, r)[0]?.cardId ?? u.cardId).name, how: u.type === 'bomber' ? '攔截' : '守備' }] as const));
  return { refs, support: false, front: canMove, hint, covered };
}
/** 選取的東西會放到哪一條線；指令、反制和不能移動的單位是 null */
export function placingLine(v: View, me: PlayerId, sel: Selection): LineName | null {
  const h = highlightsFor(v, me, sel);
  if (!sel || (h.support && h.front)) return null;
  return h.front ? 'front' : h.support ? 'support' : null;
}
/** 把「選了 A、點或拖到 B」翻成行動。回傳字串代表做不到的原因，null 代表這一點沒有意義。 */
export function intentFor(v: View, me: PlayerId, sel: Selection, ref: string): GameAction | string | null {
  if (!sel) return null;
  const uid = selUid(sel), line = ref.startsWith('line:') ? ref.slice(5) : null;
  if (sel.startsWith('hand:')) {
    const c = v.s.players[me].hand.find((x) => x.uid === uid);
    if (!c) return null;
    const block = playBlock(v, me, c);
    if (block) return block;
    const choices = playChoices(v, me, v.db.get(c.cardId));
    if (!choices.length) return { type: 'PLAY_CARD', player: me, uid };
    if (choices.includes(ref)) return { type: 'PLAY_CARD', player: me, uid, target: ref };
    return line ? '請點亮起的目標' : '不能選這個目標';
  }
  const at = locate(v.s, uid);
  if (!at) return null;
  if (line === 'front' || line === 'support') {
    if (at.line === line) return null;
    return moveBlock(v, at.unit) ?? { type: 'MOVE', player: me, uid };
  }
  const t = locate(v.s, ref);
  if (t?.owner === me || hqOwner(ref) === me) return null;
  if (!t && hqOwner(ref) === null) return null;
  return attackBlock(v, at.unit) ?? targetBlock(v, at.unit, ref) ?? { type: 'ATTACK', player: me, uid, target: ref };
}
