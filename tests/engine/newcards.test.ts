import { describe, expect, it } from 'vitest';
import silhouettes from '../../data/art/silhouettes.json';
import { isUnitType } from '../../src/cards/Card';
import { addCard, autoFill, emptyDeck } from '../../src/deck/DeckBuilder';
import { validateDeck } from '../../src/deck/DeckValidator';
import { GameEngine, type MatchConfig } from '../../src/engine/GameEngine';
import { nations } from '../../src/nations/NationRegistry';
import { core, lcg, randomGame } from '../helpers';

const fresh = core.all().filter((c) => c.set === 'reinforce');
/** 一個國家的 20 張增援卡全部放進去 */
const deckFor = (main: string) => {
  let d = emptyDeck(main);
  for (let round = 0; round < 2; round++) for (const c of fresh.filter((x) => x.nation === main)) d = addCard(d, c.id, core).deck;
  return autoFill(d, core);
};
describe('增援系列', () => {
  it('五個主要國家各 20 張，每張都有自己的剪影，兩張卡不會長得一樣', () => {
    for (const n of nations.mains()) expect([n.id, fresh.filter((c) => c.nation === n.id).length]).toEqual([n.id, 20]);
    expect(Object.keys(silhouettes).sort()).toEqual(fresh.map((c) => c.id).sort());
    const shapes = Object.values(silhouettes).map((x) => JSON.stringify(x));
    expect(new Set(shapes).size).toBe(shapes.length);
  });
  it('單位沒有兩張數值、能力和效果完全相同', () => {
    const units = fresh.filter((c) => isUnitType(c.type)), key = (c: (typeof units)[number]) => JSON.stringify([c.nation, c.type, c.cost, c.opCost, c.attack, c.defense, c.keywords, c.effects]);
    expect(new Set(units.map(key)).size).toBe(units.length);
  });
  it('全部新卡組成的牌組亂打 100 場：不會卡住、數量不會超過上限、每張都有人打出來、重播完全一致', () => {
    const mains = nations.mains().map((n) => n.id), decks = mains.map(deckFor), played = new Set<string>();
    for (const d of decks) expect(validateDeck(d, core).errors).toEqual([]);
    for (let i = 0; i < 100; i++) {
      const a = decks[i % 5]!, b = decks[(i + 1 + (i % 4)) % 5]!;
      const cfg: MatchConfig = { seed: 700 + i, terrain: 'plains', decks: [a, b], first: (i % 2) as 0 | 1 };
      const g = randomGame(cfg, lcg(i + 1), (x) => {
        const { players, front } = x.state;
        for (const p of players) { expect(p.support.length).toBeLessThanOrEqual(4); expect(p.hand.length).toBeLessThanOrEqual(9); expect(p.kredit).toBeGreaterThanOrEqual(0); }
        expect(front.units.length).toBeLessThanOrEqual(5); expect(front.owner === null).toBe(front.units.length === 0);
      });
      expect(g.state.phase).toBe('ended'); expect(g.events.some((e) => e.type === 'LOOP_GUARD')).toBe(false);
      for (const e of g.events) if (e.cardId && ['DEPLOY', 'ORDER', 'COUNTER_FIRED'].includes(e.type)) played.add(e.cardId);
      if (i % 10 === 0) expect(GameEngine.replay(cfg, g.actions, core).state).toEqual(g.state);
    }
    expect(fresh.map((c) => c.id).filter((id) => !played.has(id))).toEqual([]);
  }, 60000);
});
