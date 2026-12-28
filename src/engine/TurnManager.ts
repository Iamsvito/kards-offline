import type { Battle } from './Battle';
import { allUnits, disarmed, other, unitsOf, type PlayerId } from './GameState';
import { breaksMorale, mechanicsOf } from './keywords';
import { changeStats, drawCards, moraleDamage } from './mutations';
import { shuffle } from './rng';
import { getTerrain, RULES } from './rules';
import { checkHq, checkTurnLimit } from './WinCondition';

/** 換牌：選的牌洗回牌庫，再抽同樣張數。雙方都換完才開始第一回合。 */
export function mulligan(b: Battle, p: PlayerId, uids: string[]): void {
  const pl = b.s.players[p];
  const back = pl.hand.filter((c) => uids.includes(c.uid));
  pl.hand = pl.hand.filter((c) => !uids.includes(c.uid));
  pl.hand.push(...pl.deck.splice(0, back.length));
  pl.deck.push(...back);
  shuffle(b.s, pl.deck);
  pl.mulliganed = true;
  if (b.s.players.every((x) => x.mulliganed)) {
    b.s.phase = 'main';
    b.s.active = b.s.first;
    b.bus.emit({ type: 'GAME_START', player: b.s.first });
    startTurn(b);
  }
}
export function startTurn(b: Battle): void {
  const { s } = b;
  const p = s.active;
  const pl = s.players[p];
  s.turn++;
  pl.maxKredit = Math.min(RULES.kreditMax, pl.maxKredit + 1);
  pl.kredit = pl.maxKredit;
  if (s.front.owner === p) pl.kredit += getTerrain(s.terrain).mods.frontKredit ?? 0;
  for (const u of unitsOf(s, p)) { u.sick = false; u.moved = false; u.attacks = 0; }
  // 反制只在對手的一個回合裡有效，沒觸發就取消，花掉的補給不退
  pl.hand = pl.hand.map((c) => (c.paid === undefined ? c : disarmed(c)));
  b.bus.emit({ type: 'TURN_START', player: p, amount: pl.kredit });
  for (const u of [...unitsOf(s, p)]) for (const { m } of mechanicsOf(u)) {
    const d = m.onOwnTurnStart?.(u);
    if (d) changeStats(b, u.uid, d.attack, d.defense);
  }
  // 由左到右，每個沒滿足條件的單位各算一次；總部因此歸零就立刻結束，不抽牌也不發動延遲效果
  for (const u of unitsOf(s, p).filter((x) => breaksMorale(s, x))) moraleDamage(b, u);
  if (checkHq(b)) return;
  if (s.turn > 1 || RULES.firstPlayerDrawsOnTurnOne) drawCards(b, p, 1);
  const mine = s.delayed.filter((d) => d.owner === p);
  for (const d of mine) d.turns--;
  s.delayed = s.delayed.filter((d) => d.turns > 0);
  for (const d of mine.filter((x) => x.turns <= 0)) {
    b.bus.emit({ type: 'DELAY_FIRED', player: p, cardId: d.cardId });
    b.runActions(d.actions, { owner: p, cardId: d.cardId, depth: 1 });
  }
  // 抽空牌庫的扣血也可能在這裡結束對局
  if (checkHq(b)) return;
  b.drain();
}
export function endTurn(b: Battle): void {
  const { s } = b;
  const p = s.active;
  b.bus.emit({ type: 'TURN_END', player: p });
  b.drain();
  if (s.phase === 'ended') return;
  for (const u of allUnits(s)) u.tempAttack = 0;
  if (checkTurnLimit(b)) return;
  s.active = other(p);
  startTurn(b);
}
