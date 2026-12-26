import { describe, expect, it } from 'vitest';
import type { CardDef, EffectAction, EffectDef, TargetRequirement } from '../../src/cards/Card';
import { publicKredit } from '../../src/engine/GameState';
import { attackOf, cardCostOf } from '../../src/engine/stats';
import { mk, Table } from '../helpers';

const order = (id: string, actions: EffectAction[], target?: TargetRequirement, over: Partial<EffectDef> = {}): CardDef => ({
  id, name: id, nation: 'germany', type: 'order', cost: 1, rarity: 'common', set: 'test', status: 'TESTED', ...(target ? { target } : {}), effects: [{ trigger: 'ON_PLAY', actions, ...over }],
});
const unit = (id: string, e: EffectDef, over: Partial<CardDef> = {}) => mk(id, { effects: [e], ...over });
const counter = (id: string, c: CardDef['counter'], actions: EffectAction[]): CardDef => ({ id, name: id, nation: 'germany', type: 'countermeasure', cost: 1, rarity: 'common', set: 'test', status: 'TESTED', counter: c!, effects: [{ trigger: 'ON_COUNTER', actions }] });
const chosen = { kind: 'chosen' } as const, self = { kind: 'self' } as const, hqE = { kind: 'hq', side: 'enemy' } as const;
const play = (t: Table, id: string, target?: string) => t.act({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, id), ...(target ? { target } : {}) });
const end = (t: Table) => t.do({ type: 'END_TURN', player: t.s.active });
const ping: EffectAction = { action: 'DAMAGE', target: hqE, amount: 1 };

describe('每一種動作', () => {
  it('DAMAGE、HEAL、BUFF、DEBUFF、DESTROY', () => {
    const t = new Table([order('dmg', [{ action: 'DAMAGE', target: chosen, amount: 2 }], { side: 'enemy', includeHq: true }), order('heal', [{ action: 'HEAL', target: chosen, amount: 5 }], { side: 'any' }),
      order('buff', [{ action: 'BUFF', target: chosen, attack: 1, defense: 2 }], { side: 'friendly' }), order('deb', [{ action: 'DEBUFF', target: chosen, attack: 9, defense: 1 }], { side: 'enemy' }), order('kill', [{ action: 'DESTROY', target: chosen }], { side: 'enemy' })]);
    const a = t.put(0, 'inf'), e = t.put(1, 'inf');
    play(t, 'dmg', e.uid); expect(t.unit(e.uid)?.damage).toBe(2);
    play(t, 'dmg', 'hq1'); expect(t.s.players[1].hq).toBe(18);
    play(t, 'heal', e.uid); expect(t.unit(e.uid)?.damage).toBe(0);
    play(t, 'buff', a.uid); expect(t.unit(a.uid)).toMatchObject({ attack: 3, maxDefense: 5 });
    play(t, 'deb', e.uid); expect(t.unit(e.uid)).toMatchObject({ attack: 0, maxDefense: 2 });
    play(t, 'kill', e.uid); expect(t.unit(e.uid)).toBeUndefined();
  });
  it('降低防禦也會擊毀單位', () => {
    const t = new Table([order('deb', [{ action: 'DEBUFF', target: chosen, attack: 0, defense: 3 }], { side: 'enemy' })]); const e = t.put(1, 'inf');
    play(t, 'deb', e.uid); expect(t.unit(e.uid)).toBeUndefined();
  });
  it('DRAW、DISCARD、ADD_KREDIT、REDUCE_COST、COPY', () => {
    const t = new Table([order('draw', [{ action: 'DRAW', count: 2 }]), order('dis', [{ action: 'DISCARD', side: 'enemy', count: 1 }]), order('kr', [{ action: 'ADD_KREDIT', amount: 3 }]),
      order('cheap', [{ action: 'REDUCE_COST', amount: 1, scope: 'all' }]), order('copy', [{ action: 'COPY', target: chosen, count: 2 }], { side: 'friendly' })]);
    t.hand(1, 'inf'); const a = t.put(0, 'big');
    play(t, 'draw'); expect(t.s.players[0].hand).toHaveLength(2);
    play(t, 'dis'); expect(t.s.players[1].hand).toHaveLength(0);
    play(t, 'kr'); expect(t.s.players[0].kredit).toBe(10);
    play(t, 'copy', a.uid); expect(t.s.players[0].hand.filter((c) => c.cardId === 'big')).toHaveLength(2);
    play(t, 'cheap'); expect(cardCostOf(t, 0, t.s.players[0].hand.at(-1)!)).toBe(0);
  });
  it('SUMMON、TRANSFORM、RETURN_TO_HAND、READY、關鍵字增減', () => {
    const t = new Table([order('sum', [{ action: 'SUMMON', cardId: 'inf', count: 9 }]), order('tf', [{ action: 'TRANSFORM', target: chosen, cardId: 'big' }], { side: 'friendly' }), order('ret', [{ action: 'RETURN_TO_HAND', target: chosen }], { side: 'enemy' }),
      order('rdy', [{ action: 'READY', target: chosen }], { side: 'friendly' }), order('kw', [{ action: 'SET_KEYWORD', target: chosen, keyword: 'armor', value: 2 }], { side: 'friendly' }), order('nokw', [{ action: 'REMOVE_KEYWORD', target: chosen, keyword: 'guard' }], { side: 'enemy' })]);
    const a = t.put(0, 'inf', 'front'), e = t.put(1, 'guard');
    play(t, 'sum'); expect(t.s.players[0].support).toHaveLength(4);
    play(t, 'nokw', e.uid); t.do({ type: 'ATTACK', player: 0, uid: a.uid, target: 'hq1' });
    play(t, 'rdy', a.uid); t.do({ type: 'ATTACK', player: 0, uid: a.uid, target: 'hq1' }); expect(t.s.players[1].hq).toBe(16);
    play(t, 'tf', a.uid); expect(t.unit(a.uid)).toMatchObject({ cardId: 'big', attack: 9, attacks: 1 });
    play(t, 'kw', a.uid); expect(t.unit(a.uid)?.keywords.armor).toBe(2);
    play(t, 'ret', e.uid); expect(t.s.players[1].hand.map((c) => c.cardId)).toEqual(['guard']);
  });
  it('RANDOM_EFFECT 用同一個種子會選到同一項，不同種子兩項都會出現', () => {
    const rnd = order('rnd', [{ action: 'RANDOM_EFFECT', options: [[{ action: 'DRAW', count: 1 }], [ping]] }]);
    const results = Array.from({ length: 20 }, (_, i) => [1, 2].map(() => { const t = new Table([rnd]); t.s.rng = i; play(t, 'rnd'); return t.s.players[1].hq; }));
    expect(results.every(([a, b]) => a === b)).toBe(true);
    expect(new Set(results.map((r) => r[0]))).toEqual(new Set([19, 20]));
  });
});

describe('觸發時機', () => {
  it('ON_DEPLOY、ON_ATTACK、ON_DEFEND、ON_DAMAGE、ON_MOVE、ON_DEATH', () => {
    const cards = (['ON_DEPLOY', 'ON_ATTACK', 'ON_DEFEND', 'ON_DAMAGE', 'ON_MOVE', 'ON_DEATH'] as const).map((trigger) => unit(trigger.toLowerCase(), { trigger, actions: [ping] }));
    const t = new Table(cards);
    play(t, 'on_deploy'); expect(t.s.players[1].hq).toBe(19);
    const m = t.put(0, 'on_move'); t.do({ type: 'MOVE', player: 0, uid: m.uid }); expect(t.s.players[1].hq).toBe(18);
    const a = t.put(0, 'on_attack', 'front'), d = t.put(1, 'on_defend'), g = t.put(1, 'on_damage');
    t.do({ type: 'ATTACK', player: 0, uid: a.uid, target: d.uid });
    expect([t.s.players[0].hq, t.s.players[1].hq]).toEqual([19, 17]);
    const k = t.put(0, 'big', 'front'); t.put(1, 'on_death');
    t.do({ type: 'ATTACK', player: 0, uid: k.uid, target: g.uid }); expect(t.s.players[0].hq).toBe(19);
    const k2 = t.put(0, 'big', 'front'); t.do({ type: 'ATTACK', player: 0, uid: k2.uid, target: t.s.players[1].support.at(-1)!.uid });
    expect(t.s.players[0].hq).toBe(18);
  });
  it('回合開始、回合結束、打出指令、單位被擊毀、佔領前線', () => {
    const t = new Table([unit('ts', { trigger: 'ON_TURN_START', actions: [ping] }), unit('te', { trigger: 'ON_TURN_END', actions: [ping] }), unit('op', { trigger: 'ON_ORDER_PLAYED', oncePerTurn: true, actions: [ping] }),
      unit('ud', { trigger: 'ON_UNIT_DESTROYED', scope: 'enemy', actions: [ping] }), unit('fc', { trigger: 'ON_FRONTLINE_CAPTURE', actions: [ping] }),
      order('kill', [{ action: 'DESTROY', target: chosen }], { side: 'any' }), order('noop', [{ action: 'ADD_KREDIT', amount: 1 }])]);
    const op = t.put(0, 'op'); play(t, 'noop'); play(t, 'noop'); expect(t.s.players[1].hq).toBe(19); // 每回合一次
    play(t, 'kill', op.uid);
    const ud = t.put(0, 'ud'), mine = t.put(0, 'inf'), foe = t.put(1, 'inf');
    play(t, 'kill', mine.uid); expect(t.s.players[1].hq).toBe(19);
    play(t, 'kill', foe.uid); expect(t.s.players[1].hq).toBe(18);
    play(t, 'kill', ud.uid);
    t.put(0, 'fc'); const m = t.put(0, 'inf'); t.do({ type: 'MOVE', player: 0, uid: m.uid }); expect(t.s.players[1].hq).toBe(17);
    t.put(0, 'te'); t.put(0, 'ts'); end(t); expect(t.s.players[1].hq).toBe(16);
    end(t); expect(t.s.players[1].hq).toBe(15);
  });
  it('PASSIVE：在場時有效，離場就消失', () => {
    const t = new Table([unit('lead', { trigger: 'PASSIVE', actions: [{ action: 'BUFF', target: { kind: 'all', side: 'friendly', filter: { types: ['tank'], excludeSelf: true } }, attack: 1, defense: 0 }] }, { type: 'tank' }),
      unit('depot', { trigger: 'PASSIVE', actions: [{ action: 'REDUCE_COST', target: { kind: 'all', side: 'friendly', filter: { types: ['tank'] } }, amount: 1 }] }), order('kill', [{ action: 'DESTROY', target: chosen }], { side: 'any' })]);
    const k = t.put(0, 'tank'), l = t.put(0, 'lead'); t.put(0, 'depot'); const c = t.hand(0, 'tank');
    expect([attackOf(t, k), attackOf(t, l)]).toEqual([3, 2]);
    expect(cardCostOf(t, 0, t.s.players[0].hand.find((x) => x.uid === c)!)).toBe(0);
    play(t, 'kill', l.uid); expect(attackOf(t, t.unit(k.uid)!)).toBe(2);
  });
  it('DELAYED：指定的回合數後發動', () => {
    const t = new Table([{ ...order('late', []), effects: [{ trigger: 'DELAYED', delay: 2, actions: [ping] }] }]);
    play(t, 'late'); end(t); end(t); expect(t.s.players[1].hq).toBe(20);
    end(t); end(t); expect(t.s.players[1].hq).toBe(19);
  });
  it('條件、優先順序、本回合加成', () => {
    const t = new Table([order('cond', [ping], undefined, { condition: { type: 'CONTROLS_FRONT' } }), order('temp', [{ action: 'BUFF', target: chosen, attack: 3, defense: 0, duration: 'turn' }], { side: 'friendly' }),
      unit('low', { trigger: 'ON_TURN_END', priority: 1, actions: [{ action: 'SUMMON', cardId: 'inf', count: 1 }] }), unit('high', { trigger: 'ON_TURN_END', priority: 5, actions: [ping] })]);
    play(t, 'cond'); expect(t.s.players[1].hq).toBe(20);
    const f = t.put(0, 'inf', 'front'); play(t, 'cond'); expect(t.s.players[1].hq).toBe(19);
    play(t, 'temp', f.uid); expect(attackOf(t, t.unit(f.uid)!)).toBe(5);
    t.put(0, 'low'); t.put(0, 'high'); const r = end(t);
    expect(r.events.findIndex((e) => e.type === 'DAMAGE')).toBeLessThan(r.events.findIndex((e) => e.type === 'SUMMON'));
    expect(attackOf(t, t.unit(f.uid)!)).toBe(2);
  });
});

describe('連鎖與反制', () => {
  it('死亡會連鎖觸發，且順序固定', () => {
    const t = new Table([unit('bomb', { trigger: 'ON_DEATH', actions: [{ action: 'DAMAGE', target: { kind: 'all', side: 'any' }, amount: 3 }] }), order('dmg', [{ action: 'DAMAGE', target: chosen, amount: 3 }], { side: 'any' })]);
    const a = t.put(0, 'bomb'); t.put(0, 'bomb'); t.put(1, 'bomb'); t.put(1, 'big');
    play(t, 'dmg', a.uid);
    expect(t.s.players[0].support).toHaveLength(0);
    expect(t.s.players[1].support).toHaveLength(0);
  });
  it('無限連鎖會被擋下來，遊戲不會卡住', () => {
    const t = new Table([unit('echo', { trigger: 'ON_DAMAGE', actions: [{ action: 'DAMAGE', target: self, amount: 1 }] }, { defense: 900 }), order('dmg', [{ action: 'DAMAGE', target: chosen, amount: 1 }], { side: 'any' })]);
    const a = t.put(0, 'echo'); const r = play(t, 'dmg', a.uid);
    expect(r.events.some((e) => e.type === 'LOOP_GUARD')).toBe(true);
    expect(t.act({ type: 'END_TURN', player: 0 }).ok).toBe(true);
  });
  it('反制：取消攻擊，攻擊者照樣用掉行動和補給', () => {
    const t = new Table([counter('stop', { on: 'ATTACK' }, [{ action: 'CANCEL' }])]); t.counter(1, 'stop');
    const a = t.put(0, 'inf', 'front'); t.do({ type: 'ATTACK', player: 0, uid: a.uid, target: 'hq1' });
    expect(t.s.players[1].hq).toBe(20); expect(t.armed(1)).toBe(0); expect(t.s.players[0].kredit).toBe(9);
    expect(t.act({ type: 'ATTACK', player: 0, uid: a.uid, target: 'hq1' }).ok).toBe(false);
  });
  it('反制：條件不合不會翻開；一次只翻一張；取消指令', () => {
    const t = new Table([counter('tankonly', { on: 'ATTACK', sourceTypes: ['tank'] }, [{ action: 'CANCEL' }]), counter('deny', { on: 'ORDER' }, [{ action: 'CANCEL' }]), counter('hq', { on: 'ATTACK', againstHq: true }, [{ action: 'CANCEL' }]), order('hit', [ping])]);
    t.counter(1, 'tankonly'); t.counter(1, 'deny'); t.counter(1, 'deny');
    const a = t.put(0, 'inf', 'front'), e = t.put(1, 'inf'); t.do({ type: 'ATTACK', player: 0, uid: a.uid, target: e.uid });
    expect(t.armed(1)).toBe(3);
    play(t, 'hit'); expect(t.s.players[1].hq).toBe(20); expect(t.armed(1)).toBe(2);
  });
  it('反制：打掉移動和部署的單位、自己的回合不會觸發自己的反制', () => {
    const t = new Table([counter('mine', { on: 'MOVE' }, [{ action: 'DAMAGE', target: { kind: 'eventSource' }, amount: 3 }]), counter('shell', { on: 'DEPLOY' }, [{ action: 'DAMAGE', target: { kind: 'eventSource' }, amount: 3 }])]);
    t.counter(1, 'mine'); t.counter(1, 'shell'); t.counter(0, 'mine');
    const a = t.put(0, 'inf'); t.do({ type: 'MOVE', player: 0, uid: a.uid }); expect(t.unit(a.uid)).toBeUndefined(); expect(t.s.front.owner).toBeNull();
    play(t, 'inf'); expect(t.s.players[0].support).toHaveLength(0);
    expect(t.armed(0)).toBe(1);
  });
  it('反制留在手上：付費啟動、同回合收回會退費、對手看不出來', () => {
    const t = new Table([counter('stop', { on: 'ATTACK' }, [{ action: 'CANCEL' }])]), uid = t.hand(0, 'stop'), me = () => t.s.players[0];
    const toggle = () => t.do({ type: 'PLAY_CARD', player: 0, uid });
    toggle(); expect(me().hand).toHaveLength(1); expect([me().kredit, publicKredit(me()), t.armed(0)]).toEqual([9, 10, 1]);
    toggle(); expect([me().kredit, t.armed(0)]).toEqual([10, 0]);
    me().kredit = 1; toggle(); expect(me().kredit).toBe(0); toggle(); expect(me().kredit).toBe(1); // 補給用光也能收回
  });
  it('反制只在對手的下一個回合有效，沒觸發就失效、不退費，之後可以再啟動', () => {
    const t = new Table([counter('stop', { on: 'ATTACK' }, [{ action: 'CANCEL' }])]), uid = t.hand(0, 'stop');
    t.do({ type: 'PLAY_CARD', player: 0, uid }); t.do({ type: 'END_TURN', player: 0 }); expect(t.armed(0)).toBe(1);
    t.do({ type: 'END_TURN', player: 1 }); expect(t.armed(0)).toBe(0);
    expect(t.s.players[0].hand.some((c) => c.uid === uid)).toBe(true); expect(t.s.players[0].kredit).toBe(t.s.players[0].maxKredit);
    t.do({ type: 'END_TURN', player: 0 }); const a = t.put(1, 'inf', 'front');
    t.do({ type: 'ATTACK', player: 1, uid: a.uid, target: 'hq0' }); expect(t.s.players[0].hq).toBe(18); // 沒啟動就不會翻開
    t.do({ type: 'END_TURN', player: 1 }); t.do({ type: 'PLAY_CARD', player: 0, uid }); t.do({ type: 'END_TURN', player: 0 });
    t.do({ type: 'ATTACK', player: 1, uid: a.uid, target: 'hq0' });
    expect(t.s.players[0].hq).toBe(18); expect(t.s.players[0].hand.some((c) => c.uid === uid)).toBe(false); expect(t.s.players[0].discard.some((c) => c.uid === uid && c.paid === undefined)).toBe(true);
  });
});
