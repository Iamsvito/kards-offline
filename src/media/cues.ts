import type { CardDef } from '../cards/Card';
import type { GameEvent } from '../engine/EventBus';
import type { PlayerId, Ref } from '../engine/GameState';
import { DEFAULT_FX, DEFAULT_SOUNDS } from './builtin';
import { NONE, type Cue, type FxSlot, type Theme } from './types';

/** 事件換成「要播什麼」。純函式，不碰畫面和聲音，方便測試。 */
type Find = (cardId: string) => CardDef | undefined;
export interface SoundCue { ref: string; delay: number }
export interface FxCue { ref: string; at: Ref | 'center'; from?: Ref; delay: number }

const SLOT: Partial<Record<GameEvent['type'], 'enter' | 'attack' | 'death'>> = { DEPLOY: 'enter', SUMMON: 'enter', ORDER: 'enter', COUNTER_FIRED: 'enter', ATTACK: 'attack', DEATH: 'death' };
const MAX_SOUNDS = 4, MAX_FX = 12;

/** 一次行動可能有很多事件，預設音效只挑最重要的一個 */
function mainCue(all: GameEvent[], viewer: PlayerId): { cue: Cue; types: Array<GameEvent['type']> } | null {
  // 對手啟動反制是秘密，不能有聲音
  const events = all.filter((e) => (e.type !== 'COUNTER_SET' && e.type !== 'COUNTER_UNSET') || e.player === viewer);
  const over = events.find((e) => e.type === 'GAME_OVER');
  if (over) return { cue: over.player === viewer ? 'win' : 'lose', types: [] };
  const order: Array<[Cue, Array<GameEvent['type']>]> = [
    ['counter', ['COUNTER_FIRED']], ['boom', ['DEATH']], ['hit', ['DAMAGE', 'ATTACK', 'MORALE']], ['heal', ['HEAL']], ['move', ['MOVE']], ['card', ['DEPLOY', 'ORDER', 'COUNTER_SET', 'COUNTER_UNSET']], ['turn', ['TURN_START']],
  ];
  const hit = order.find(([, types]) => events.some((e) => types.includes(e.type)));
  return hit ? { cue: hit[0], types: hit[1] } : null;
}
export function soundsFor(events: GameEvent[], viewer: PlayerId, find: Find, theme: Theme): SoundCue[] {
  const out: string[] = [], covered = new Set<GameEvent['type']>();
  for (const e of events) {
    const slot = SLOT[e.type], own = slot && e.cardId ? find(e.cardId)?.look?.sounds?.[slot] : undefined;
    if (!own) continue;
    covered.add(e.type); if (own !== NONE && !out.includes(own)) out.push(own);
  }
  const main = mainCue(events, viewer);
  if (main && !main.types.some((t) => covered.has(t))) { const ref = theme.sounds[main.cue] ?? DEFAULT_SOUNDS[main.cue]; if (ref !== NONE && !out.includes(ref)) out.push(ref); }
  return out.slice(0, MAX_SOUNDS).map((ref, i) => ({ ref, delay: i * 0.12 }));
}
export function fxFor(events: GameEvent[], find: Find, theme: Theme): FxCue[] {
  const out: FxCue[] = [];
  const add = (slot: FxSlot, own: string | undefined, at: FxCue['at'], from: Ref | undefined, delay: number): void => {
    const ref = own ?? theme.fx[slot] ?? DEFAULT_FX[slot];
    if (ref !== NONE) out.push({ ref, at, ...(from !== undefined ? { from } : {}), delay });
  };
  events.forEach((e, i) => {
    const look = e.cardId ? find(e.cardId)?.look?.fx : undefined;
    if ((e.type === 'DEPLOY' || e.type === 'SUMMON') && e.uid) add('enter', look?.enter, e.uid, undefined, 0);
    if (e.type === 'ATTACK' && e.target && e.uid) add('attack', look?.attack, e.target, e.uid, 0);
    if (e.type === 'DEATH' && e.uid) add('death', look?.death, e.uid, undefined, 0.25);
    if (e.type === 'HEAL' && e.target) add('heal', undefined, e.target, undefined, 0.1);
    // 指令和反制沒有自己的位置：畫在它打到的每個目標上，沒有目標就畫在戰場中央；沒有自訂就不畫
    if ((e.type === 'ORDER' || e.type === 'COUNTER_FIRED') && look?.enter) {
      const next = events.findIndex((x, j) => j > i && (x.type === 'ORDER' || x.type === 'COUNTER_FIRED'));
      const hits = [...new Set(events.slice(i + 1, next < 0 ? undefined : next).filter((x) => x.type === 'DAMAGE' || x.type === 'STATS' || x.type === 'HEAL').map((x) => x.target).filter((t) => t !== undefined))];
      for (const at of hits.length ? hits : ['center' as const]) add('enter', look.enter, at, undefined, 0);
    }
  });
  return out.slice(0, MAX_FX);
}
