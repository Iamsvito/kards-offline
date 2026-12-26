import { describe, expect, it } from 'vitest';
import { applyAction, GameEngine } from '../../src/engine/GameEngine';
import { RULES } from '../../src/engine/rules';
import { config, core, lcg, newGame, randomGame, Table } from '../helpers';

const end = (p: 0 | 1) => ({ type: 'END_TURN', player: p }) as const;

describe('回合與補給', () => {
  it('換牌後才開始，先攻 4 張、後攻 5 張', () => {
    const g = new GameEngine(config(), core);
    expect(g.state.players.map((p) => p.hand.length)).toEqual([RULES.firstHand, RULES.secondHand]);
    expect(g.dispatch(end(0)).ok).toBe(false);
    const uid = g.state.players[0].hand[0]!.uid;
    g.dispatch({ type: 'MULLIGAN', player: 0, uids: [uid] });
    expect(g.state.players[0].hand).toHaveLength(4);
    expect(g.dispatch({ type: 'MULLIGAN', player: 0, uids: [] }).ok).toBe(false);
    g.dispatch({ type: 'MULLIGAN', player: 1, uids: [] });
    expect(g.state.phase).toBe('main');
    expect(g.state.turn).toBe(1);
  });
  it('補給上限每回合 +1，回合開始補滿，最多 12', () => {
    const g = newGame();
    const seen: number[] = [];
    for (let i = 0; i < 30; i++) { if (g.state.active === 0) seen.push(g.state.players[0].kredit); g.dispatch(end(g.state.active)); }
    expect(seen.slice(0, 14)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 12]);
  });
  it('先攻第一回合不抽牌，之後每回合抽 1 張', () => {
    const g = newGame();
    expect(g.state.players[0].hand).toHaveLength(4);
    g.dispatch(end(0));
    expect(g.state.players[1].hand).toHaveLength(6);
    expect(g.state.players[1].kredit).toBe(1); // 後攻只多一張起手牌，沒有額外補給
    g.dispatch(end(1));
    expect(g.state.players[0].hand).toHaveLength(5);
  });
  it('還沒輪到時不能行動', () => { expect(newGame().dispatch(end(1)).reason).toBe('還沒輪到你'); });
  it('手牌滿了，抽到的牌進棄牌堆', () => {
    const t = new Table();
    for (let i = 0; i < RULES.handMax; i++) t.hand(1, 'inf');
    t.do(end(0));
    expect(t.s.players[1].hand).toHaveLength(RULES.handMax);
    expect(t.s.players[1].discard).toHaveLength(1);
  });
  it('牌庫空了，每次抽牌扣血 1、2、3…', () => {
    const t = new Table();
    t.s.players[1].deck = [];
    t.do(end(0)); expect(t.s.players[1].hq).toBe(19);
    t.do(end(1)); t.do(end(0)); expect(t.s.players[1].hq).toBe(17);
  });
  it('抽空牌庫也能分出勝負', () => {
    const t = new Table(); t.s.players[1].deck = []; t.s.players[1].hq = 1;
    t.do(end(0));
    expect(t.s.winner).toBe(0);
  });
  it('部署和行動會花補給，不夠就擋下並說明原因', () => {
    const t = new Table(); const a = t.hand(0, 'inf');
    t.s.players[0].kredit = 0;
    expect(t.act({ type: 'PLAY_CARD', player: 0, uid: a }).reason).toContain('補給不足');
    t.s.players[0].kredit = 1;
    t.do({ type: 'PLAY_CARD', player: 0, uid: a });
    expect(t.s.players[0].kredit).toBe(0);
  });
  it('投降和回合上限', () => {
    const t = new Table(); t.do({ type: 'CONCEDE', player: 0 });
    expect(t.s.winner).toBe(1);
    const u = new Table(); u.s.turn = RULES.turnLimit; u.do(end(0));
    expect(u.s.winner).toBe('draw');
  });
});

describe('決定性與完整對局', () => {
  it('執行行動不會改到原本的局面', () => {
    const g = newGame(); const before = JSON.stringify(g.state);
    applyAction(g.state, end(0), core);
    expect(JSON.stringify(g.state)).toBe(before);
  });
  it('隨機亂打 210 場：不崩潰、不變量成立、重播完全一致', () => {
    const rnd = lcg(99);
    const terrains = ['plains', 'snow', 'desert', 'city', 'jungle', 'coast'];
    for (let i = 0; i < 210; i++) {
      const cfg = { ...config(i, i % 7, (i * 3 + 1) % 7, terrains[i % 6]), first: (i % 2) as 0 | 1 };
      const g = randomGame(cfg, rnd, (x) => {
        const { s } = { s: x.state };
        for (const p of s.players) {
          expect(p.kredit).toBeGreaterThanOrEqual(0);
          expect(p.hand.length).toBeLessThanOrEqual(RULES.handMax);
          expect(p.support.length).toBeLessThanOrEqual(RULES.supportUnitSlots);
        }
        expect(s.front.units.length).toBeLessThanOrEqual(RULES.frontSlots);
        expect(s.front.units.every((u) => u.owner === s.front.owner)).toBe(true);
        expect(s.front.owner === null).toBe(s.front.units.length === 0);
        for (const u of [...s.front.units, ...s.players[0].support, ...s.players[1].support]) expect(u.maxDefense).toBeGreaterThan(u.damage);
      });
      expect(g.state.phase).toBe('ended');
      expect(g.events.some((e) => e.type === 'LOOP_GUARD')).toBe(false);
      if (i % 10 === 0) expect(GameEngine.replay(cfg, g.actions, core).state).toEqual(g.state);
    }
  }, 60000);
});
