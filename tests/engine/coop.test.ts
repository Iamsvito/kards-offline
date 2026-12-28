import { describe, expect, it } from 'vitest';
import { AIController } from '../../src/ai/AIController';
import { evaluate } from '../../src/ai/ActionEvaluator';
import { importCsv } from '../../src/cards/CardLoader';
import { keywordLabels } from '../../src/cards/describe';
import { suggestCost } from '../../src/cards/effectForm';
import { moraleLoss } from '../../src/engine/keywords';
import { GameEngine } from '../../src/engine/GameEngine';
import { config, core, deckOf, lcg, mk, randomGame, Table } from '../helpers';

const round = (t: Table) => { t.do({ type: 'END_TURN', player: 0 }); return t.do({ type: 'END_TURN', player: 1 }); };
const hq = (t: Table) => t.s.players[0].hq;

describe('協力與士氣傷害', () => {
  it('沒有同國友軍時，每次觸發依序扣 1、2、3、4', () => {
    const t = new Table(), seen: number[] = []; t.put(0, 'coop');
    for (let i = 0; i < 4; i++) { round(t); seen.push(hq(t)); }
    expect(seen).toEqual([19, 17, 14, 10]);
  });
  it('有另一個同國友軍就沒事，在不在同一條線都算；別國和敵方的不算', () => {
    const t = new Table(); t.put(0, 'coop'); t.put(0, 'inf', 'front'); round(t); expect(hq(t)).toBe(20);
    const two = new Table(); two.put(0, 'coop'); two.put(0, 'coop'); round(two); expect(hq(two)).toBe(20);
    const no = new Table(); no.put(0, 'coop'); no.put(0, 'other'); no.put(1, 'inf'); round(no); expect(hq(no)).toBe(19);
  });
  it('只在自己的回合開始時檢查', () => {
    const t = new Table(); t.put(0, 'coop'); t.do({ type: 'END_TURN', player: 0 });
    expect([hq(t), t.s.players[1].hq]).toEqual([20, 20]);
  });
  it('滿足條件不會讓次數歸零', () => {
    const t = new Table(); t.put(0, 'coop'); round(t); expect(hq(t)).toBe(19);
    const f = t.put(0, 'inf'); round(t); expect(hq(t)).toBe(19);
    t.s.players[0].support = t.s.players[0].support.filter((u) => u.uid !== f.uid); round(t); expect(hq(t)).toBe(17);
  });
  it('好幾個單位都沒滿足時各算一次；雙方分開累計', () => {
    const t = new Table([mk('coop_jp', { nation: 'japan', keywords: { coop: 1 } })]);
    t.put(0, 'coop'); t.put(0, 'coop_jp'); t.put(1, 'coop');
    expect([moraleLoss(t.s, 0), moraleLoss(t.s, 1)]).toEqual([3, 1]);
    round(t); expect([hq(t), t.s.players[1].hq]).toEqual([17, 19]);
    expect(moraleLoss(t.s, 0)).toBe(7);
  });
  it('是獨立的事件，不算一般傷害；和牌庫抽空的扣血分開計算', () => {
    const t = new Table(); t.put(0, 'coop'); t.s.players[0].deck = [];
    const e = round(t).events;
    expect(e.filter((x) => x.type === 'MORALE')).toMatchObject([{ player: 0, target: 'hq0', amount: 1 }]);
    expect(e.filter((x) => x.type === 'DAMAGE')).toHaveLength(1); // 只有牌庫抽空那 1 點
    expect([hq(t), t.s.players[0].morale, t.s.players[0].fatigue]).toEqual([18, 1, 1]);
  });
  it('總部因此歸零就輸，不會再抽牌', () => {
    const t = new Table(); t.put(0, 'coop'); t.s.players[0].hq = 1; round(t);
    expect(t.s).toMatchObject({ phase: 'ended', winner: 1, endReason: 'hq' }); expect(t.s.players[0].hand).toHaveLength(0);
  });
  it('失去協力就不再檢查', () => {
    const t = new Table(), u = t.put(0, 'coop'); delete t.unit(u.uid)!.keywords.coop; round(t); expect(hq(t)).toBe(20);
  });
  it('試算表可以填「協力」，卡面不帶數字，參考費用比沒有協力低或相同', () => {
    const r = importCsv('名稱,國家,兵種,費用,攻擊,防禦,關鍵字\n並肩小隊,德國,步兵,2,3,3,協力、守備', core);
    expect(r.errors).toEqual([]); expect(r.cards[0]).toMatchObject({ status: 'EFFECT_IMPLEMENTED', keywords: { coop: 1, guard: 1 } });
    expect(keywordLabels(r.cards[0]!)).toContain('協力');
    expect(suggestCost(mk('a', { keywords: { coop: 1 } }))).toBeLessThanOrEqual(suggestCost(mk('a'))!);
  });
  it('電腦對手會避免落單，手上有同國單位時會補上', () => {
    const alone = new Table(); alone.put(0, 'coop'); alone.put(0, 'other');
    const pair = new Table(); pair.put(0, 'coop'); pair.put(0, 'inf');
    expect(evaluate(pair, 0)).toBeGreaterThan(evaluate(alone, 0));
    for (const d of ['normal', 'hard'] as const) {
      const t = new Table(); t.put(0, 'coop'); t.s.players[0].morale = 4; t.s.players[0].kredit = 1; t.hand(0, 'other'); const uid = t.hand(0, 'inf');
      expect(new AIController(0, d, t.db, 3).next(t.s)).toMatchObject({ type: 'PLAY_CARD', uid });
    }
  });
  it('整副協力牌組亂打 40 場：不崩潰，重播一致', () => {
    const cards = ['germany', 'japan'].flatMap((nation) => Array.from({ length: 5 }, (_, i) => mk(`co_${nation}${i}`, { nation, keywords: { coop: 1 } })));
    const db = core.with(cards), deck = { hq: deckOf(0).hq, cards: Object.fromEntries(cards.map((c) => [c.id, 4])) }, rnd = lcg(5);
    let hits = 0;
    for (let i = 0; i < 40; i++) {
      const cfg = { ...config(i), decks: [deck, deck] as [typeof deck, typeof deck] }, g = randomGame(cfg, rnd, undefined, db);
      expect(g.state.phase).toBe('ended'); expect(GameEngine.replay(cfg, g.actions, db).state).toEqual(g.state);
      hits += g.events.filter((e) => e.type === 'MORALE').length;
    }
    expect(hits).toBeGreaterThan(20);
  }, 60000);
});
