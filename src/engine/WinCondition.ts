import type { Battle } from './Battle';
import type { GameState, PlayerId } from './GameState';
import { RULES } from './rules';

function finish(b: Battle, winner: PlayerId | 'draw', reason: NonNullable<GameState['endReason']>): void {
  if (b.s.phase === 'ended') return;
  b.s.phase = 'ended';
  b.s.winner = winner;
  b.s.endReason = reason;
  b.bus.emit({ type: 'GAME_OVER', player: winner === 'draw' ? b.s.active : winner });
}
/** 總部歸零就結束；同時歸零算平手 */
export function checkHq(b: Battle): boolean {
  const dead = b.s.players.map((p) => p.hq <= 0);
  if (dead[0] && dead[1]) finish(b, 'draw', 'hq');
  else if (dead[0]) finish(b, 1, 'hq');
  else if (dead[1]) finish(b, 0, 'hq');
  return b.s.phase === 'ended';
}
export const concede = (b: Battle, loser: PlayerId): void => finish(b, loser === 0 ? 1 : 0, 'concede');
export function checkTurnLimit(b: Battle): boolean {
  if (b.s.turn >= RULES.turnLimit) finish(b, 'draw', 'turnLimit');
  return b.s.phase === 'ended';
}
