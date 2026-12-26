import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { balancedSlot } from '../../src/engine/placement';
import { config, core, lcg, randomGame, Table } from '../helpers';
import { slotAt } from '../../src/components/Battlefield/useSlide';

/** 支援線由左到右，H 是總部 */
const row = (t: Table): string => { const p = t.s.players[0], r = p.support.map((u) => u.cardId); r.splice(p.hqIndex, 0, 'H'); return r.join(' '); };
const play = (t: Table, id: string, at?: number) => t.act({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, id), ...(at === undefined ? {} : { at }) });

describe('線上的位置', () => {
  it('可以放在任何兩張牌之間，也可以放在總部左邊', () => {
    const t = new Table();
    play(t, 'inf', 0); expect(row(t)).toBe('inf H');
    play(t, 'tank', 2); expect(row(t)).toBe('inf H tank');
    play(t, 'art', 1); expect(row(t)).toBe('inf art H tank');
    play(t, 'ftr', 3); expect(row(t)).toBe('inf art H ftr tank');
  });
  it('單位離開後，總部兩邊的順序不變', () => {
    const t = new Table(); play(t, 'blitz', 0); play(t, 'tank', 2); play(t, 'art', 0);
    expect(row(t)).toBe('art blitz H tank');
    t.do({ type: 'MOVE', player: 0, uid: t.s.players[0].support[1]!.uid });
    expect(row(t)).toBe('art H tank');
  });
  it('移動到前線能選位置', () => {
    const t = new Table(); t.put(0, 'inf', 'front'); t.put(0, 'inf', 'front'); const k = t.put(0, 'tank');
    t.do({ type: 'MOVE', player: 0, uid: k.uid, at: 1 });
    expect(t.s.front.units.map((u) => u.cardId)).toEqual(['inf', 'tank', 'inf']);
  });
  it('不存在的位置會被擋下，指令不能指定位置', () => {
    const t = new Table();
    for (const at of [-1, 2, 0.5]) expect(play(t, 'inf', at).reason).toBe('沒有這個位置');
    expect(play(t, 'us_arsenal', 0).ok).toBe(false);
  });
  it('沒寫位置就放最右邊，舊紀錄照樣能重播', () => {
    const t = new Table(); play(t, 'inf'); play(t, 'tank'); expect(row(t)).toBe('H inf tank');
    const cfg = config(8), g = randomGame(cfg, lcg(4));
    expect(g.actions.some((a) => 'at' in a)).toBe(false);
    expect(GameEngine.replay(cfg, g.actions, core).state).toEqual(g.state);
  });
  it('建議位置會讓總部留在中間；由游標位置算出要插在哪裡', () => {
    const t = new Table(); for (let i = 0; i < 4; i++) play(t, 'inf', balancedSlot(t.s, 0, 'support'));
    expect(row(t)).toBe('inf inf H inf inf');
    expect([50, 150, 250, 999].map((x) => slotAt([100, 200, 300], x))).toEqual([0, 1, 2, 3]);
  });
});
