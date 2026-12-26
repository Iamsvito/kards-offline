import { describe, expect, it } from 'vitest';
import type { CardDef, KeywordId } from '../../src/cards/Card';
import { attackTargets, coveredTargets } from '../../src/engine/CombatResolver';
import { highlightsFor } from '../../src/components/Battlefield/controls';
import { guardSlot } from '../../src/engine/placement';
import { attackOf, opCostOf } from '../../src/engine/stats';
import { mk, Table } from '../helpers';

/** 給一個單位關鍵字的指令 */
const order = (id: string, keyword: KeywordId): CardDef => ({ id, name: id, nation: 'germany', type: 'order', cost: 0, rarity: 'common', set: 'test', status: 'TESTED', target: { side: 'any' }, effects: [{ trigger: 'ON_PLAY', actions: [{ action: 'SET_KEYWORD', target: { kind: 'chosen' }, keyword }] }] });

const atk = (uid: string, target: string) => ({ type: 'ATTACK', player: 0, uid, target }) as const;
const mv = (uid: string) => ({ type: 'MOVE', player: 0, uid }) as const;

describe('移動與前線', () => {
  it('佔領前線、前線被佔時不能進去、最多 5 個', () => {
    const t = new Table(); const a = t.put(0, 'inf');
    const r = t.do(mv(a.uid));
    expect(t.s.front.owner).toBe(0);
    expect(r.events.some((e) => e.type === 'FRONT_CAPTURED')).toBe(true);
    const u = new Table(); u.put(1, 'inf', 'front'); const b = u.put(0, 'inf');
    expect(u.act(mv(b.uid)).reason).toContain('敵軍');
    const f = new Table(); for (let i = 0; i < 5; i++) f.put(0, 'inf', 'front'); const c = f.put(0, 'inf');
    expect(f.act(mv(c.uid)).reason).toContain('滿');
  });
  it('單位不能自己從前線退回支援線', () => {
    const t = new Table(); for (const id of ['inf', 'tank']) expect(t.act(mv(t.put(0, id, 'front').uid)).reason).toContain('不能自己退回');
  });
  it('支援線最多 4 個單位；剛部署不能動', () => {
    const t = new Table(); for (let i = 0; i < 4; i++) t.put(0, 'inf');
    expect(t.act({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'inf') }).reason).toContain('滿');
    const u = new Table(), uid = u.hand(0, 'inf'); u.do({ type: 'PLAY_CARD', player: 0, uid });
    expect(u.act(mv(uid)).reason).toContain('剛部署');
  });
  it('火砲和飛機也能進前線，但移動和攻擊只能選一個', () => {
    for (const id of ['art', 'ftr', 'bmb']) {
      const t = new Table(), a = t.put(0, id), b = t.put(0, id);
      t.do(mv(a.uid)); expect(t.s.front.owner).toBe(0); expect(t.act(atk(a.uid, 'hq1')).reason).toContain('移動過');
      t.do(atk(b.uid, 'hq1')); expect(t.act(mv(b.uid)).reason).toContain('攻擊過');
    }
  });
  it('坦克可以先攻擊再移動，兩次各付一次行動費', () => {
    const t = new Table(), k = t.put(0, 'tank'), e = t.put(1, 'inf', 'front'); t.unit(e.uid)!.damage = 2;
    t.do(atk(k.uid, e.uid)); t.do(mv(k.uid)); expect([t.s.front.owner, t.s.players[0].kredit]).toEqual([0, 8]);
  });
  it('步兵只能移動或攻擊，坦克兩個都可以', () => {
    const t = new Table(); const i = t.put(0, 'inf'), k = t.put(0, 'tank');
    t.do(mv(i.uid)); t.do(mv(k.uid));
    expect(t.act(atk(i.uid, 'hq1')).reason).toContain('移動過');
    t.do(atk(k.uid, 'hq1'));
    expect(t.s.players[1].hq).toBe(18);
  });
});

describe('攻擊', () => {
  it('地面單位要在前線才能打支援線和總部', () => {
    const t = new Table(); const a = t.put(0, 'inf'); const e = t.put(1, 'inf');
    expect(t.act(atk(a.uid, e.uid)).reason).toContain('推進到前線');
    expect(t.act(atk(a.uid, 'hq1')).ok).toBe(false);
    expect(t.act(atk(a.uid, a.uid)).reason).toContain('自己');
  });
  it('雙方互相造成傷害，防禦歸零就擊毀並進棄牌堆', () => {
    const t = new Table(); const a = t.put(0, 'big'), e = t.put(1, 'inf', 'front');
    t.do(atk(a.uid, e.uid));
    expect(t.unit(a.uid)?.damage).toBe(2);
    expect(t.unit(e.uid)).toBeUndefined();
    expect(t.s.front.owner).toBeNull();
    expect(t.s.players[1].discard).toHaveLength(1);
  });
  it('反擊：火砲攻擊不受反擊；轟炸機攻擊只受戰鬥機反擊，被打時不反擊；其他都會反擊', () => {
    const all = ['inf', 'tank', 'art', 'ftr', 'bmb'], hurt: Record<string, string[]> = { inf: ['inf', 'tank', 'art', 'ftr'], tank: ['inf', 'tank', 'art', 'ftr'], art: [], ftr: ['inf', 'tank', 'art', 'ftr'], bmb: ['ftr'] };
    for (const x of all) for (const y of all) {
      const t = new Table(); const a = t.put(0, x, 'front'), e = t.put(1, y);
      t.do(atk(a.uid, e.uid));
      expect([x, y, t.unit(a.uid)?.damage, t.unit(e.uid)?.damage]).toEqual([x, y, hurt[x]!.includes(y) ? 2 : 0, 2]);
    }
  });
  it('戰鬥機攔截：轟炸機要先打同一條線的戰鬥機，總部也受保護', () => {
    const t = new Table(), b = t.put(0, 'bmb'), x = t.put(1, 'inf'), f1 = t.put(1, 'ftr'), y = t.put(1, 'inf'), f2 = t.put(1, 'ftr'), front = t.put(1, 'inf', 'front');
    expect(attackTargets(t, t.unit(b.uid)!).sort()).toEqual([f1.uid, f2.uid, front.uid].sort());
    expect(t.act(atk(b.uid, 'hq1')).reason).toContain('攔截'); expect(t.act(atk(b.uid, x.uid)).reason).toContain('攔截'); void y;
    // 只攔轟炸機，不攔火砲和戰鬥機
    for (const id of ['art', 'ftr']) expect(attackTargets(t, t.put(0, id))).toHaveLength(6);
  });
  it('有煙幕的戰鬥機不會攔截（原版查不到，這是我們的決定）', () => {
    const t = new Table(), b = t.put(0, 'bmb'), f = t.put(1, 'ftr'); t.unit(f.uid)!.keywords.smoke = 1;
    expect(attackTargets(t, t.unit(b.uid)!)).toEqual(['hq1']);
  });
  it('打掉總部就獲勝，之後不能再行動', () => {
    const t = new Table(); const a = t.put(0, 'big', 'front'); t.s.players[1].hq = 9;
    t.do(atk(a.uid, 'hq1'));
    expect(t.s).toMatchObject({ phase: 'ended', winner: 0, endReason: 'hq' });
    expect(t.act({ type: 'END_TURN', player: 0 }).reason).toContain('結束');
  });
  it('攻擊力 0 不能攻擊，不能指揮敵方單位', () => {
    const t = new Table(); const a = t.put(0, 'zero', 'front'), e = t.put(1, 'inf');
    expect(t.act(atk(a.uid, 'hq1')).reason).toContain('攻擊力');
    expect(t.act(mv(e.uid)).reason).toContain('敵方');
  });
});

describe('關鍵字', () => {
  it('守備：只保護左右緊鄰的單位和總部', () => {
    const t = new Table(); const a = t.put(0, 'inf', 'front'), far = t.put(1, 'inf'), near = t.put(1, 'inf'), g = t.put(1, 'guard');
    const targets = (hq: number) => { t.s.players[1].hqIndex = hq; return attackTargets(t, t.unit(a.uid)!).sort(); };
    expect(targets(3)).toEqual([far.uid, g.uid].sort()); // 遠、近、守、總部
    expect(t.act(atk(a.uid, 'hq1')).reason).toContain('守備'); expect(t.act(atk(a.uid, near.uid)).reason).toContain('守備');
    expect(targets(0)).toEqual([far.uid, g.uid, 'hq1'].sort()); // 總部、遠、近、守
    expect(targets(2)).toEqual([far.uid, near.uid, g.uid].sort()); // 遠、近、總部、守
    t.do(atk(a.uid, far.uid));
  });
  it('守備：擋步兵、坦克和戰鬥機，不擋火砲和轟炸機', () => {
    for (const [id, open] of [['inf', false], ['tank', false], ['ftr', false], ['art', true], ['bmb', true]] as const) {
      const t = new Table(), a = t.put(0, id, 'front'), x = t.put(1, 'inf'), g = t.put(1, 'guard'); t.s.players[1].hqIndex = 2; // 步、守、總部
      expect([id, attackTargets(t, t.unit(a.uid)!).sort()]).toEqual([id, open ? [g.uid, 'hq1', x.uid].sort() : [g.uid]]);
      expect(coveredTargets(t, t.unit(a.uid)!).sort()).toEqual(open ? [] : ['hq1', x.uid].sort());
    }
  });
  it('選了攻擊者之後，畫面會標出被擋住的目標和是誰擋的', () => {
    const t = new Table(), b = t.put(0, 'bmb'), i = t.put(0, 'inf', 'front'); t.put(1, 'ftr'); const g = t.put(1, 'guard'), x = t.put(1, 'inf'); t.s.players[1].hqIndex = 0; // 總部、戰、守、步
    expect([...highlightsFor(t, 0, `unit:${b.uid}`).covered]).toEqual([['hq1', { by: 'ftr', how: '攔截' }], [g.uid, { by: 'ftr', how: '攔截' }], [x.uid, { by: 'ftr', how: '攔截' }]]);
    expect(highlightsFor(t, 0, `unit:${i.uid}`).covered.get(x.uid)).toEqual({ by: 'guard', how: '守備' });
    expect(highlightsFor(t, 0, `unit:${i.uid}`).refs.has('hq1')).toBe(true);
  });
  it('守備：兩個並排時都能直接打；中間隔著總部也一樣；前線的守備只看左右', () => {
    const t = new Table(); const p = t.put(0, 'inf', 'front'), g1 = t.put(1, 'guard'), g2 = t.put(1, 'guard'), x = t.put(1, 'inf');
    t.s.players[1].hqIndex = 0; expect(attackTargets(t, t.unit(p.uid)!).sort()).toEqual([g1.uid, g2.uid].sort()); // 總部、守、守、步
    t.s.players[1].hqIndex = 1; expect(attackTargets(t, t.unit(p.uid)!).sort()).toEqual([g1.uid, g2.uid].sort()); // 守、總部、守、步
    t.do(atk(p.uid, g2.uid)); expect(t.unit(g2.uid)?.damage).toBe(2); void x;
    const f = new Table(); const q = f.put(0, 'inf'); f.put(1, 'inf', 'front'); const g = f.put(1, 'guard', 'front'); f.put(1, 'inf', 'front'); const c = f.put(1, 'inf', 'front');
    expect(attackTargets(f, f.unit(q.uid)!).sort()).toEqual([g.uid, c.uid].sort());
  });
  it('守備和煙幕不能同時存在', () => {
    const t = new Table([order('mist', 'smoke'), order('watch', 'guard'), mk('both', { keywords: { guard: 1, smoke: 1 } })]);
    const g = t.put(0, 'guard'), s = t.put(0, 'smoke');
    t.do({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'mist'), target: g.uid }); expect(t.unit(g.uid)?.keywords).toEqual({ guard: 1 });
    t.do({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'watch'), target: s.uid }); expect(t.unit(s.uid)?.keywords).toEqual({ guard: 1 });
    expect(t.put(0, 'both').keywords).toEqual({ guard: 1 });
  });
  it('電腦把守備單位放在總部旁邊，第二個放另一側', () => {
    const t = new Table(); t.put(1, 'inf'); t.put(1, 'inf'); t.s.players[1].hqIndex = 1;
    expect(guardSlot(t.s, 1, 'support')).toBe(1);
    t.s.players[1].support[0]!.keywords.guard = 1; expect(guardSlot(t.s, 1, 'support')).toBe(2);
  });
  it('煙幕：不能被攻擊，但指令選得到；移動或攻擊後消失；前線的單位不能有', () => {
    const t = new Table([order('mist', 'smoke')]); const a = t.put(0, 'inf', 'front'), e = t.put(1, 'smoke');
    expect(t.act(atk(a.uid, e.uid)).reason).toContain('煙幕');
    expect(t.act({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'mist'), target: e.uid }).ok).toBe(true);
    const s = t.put(0, 'smoke'), k = t.put(0, 'art'); t.unit(k.uid)!.keywords.smoke = 1;
    const r = t.do(mv(s.uid)); expect(t.unit(s.uid)?.keywords.smoke).toBeUndefined(); expect(r.events.some((x) => x.type === 'KEYWORD_REMOVED')).toBe(true);
    t.do(atk(k.uid, 'hq1')); expect(t.unit(k.uid)?.keywords.smoke).toBeUndefined();
    t.do({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'mist'), target: a.uid }); expect(t.unit(a.uid)?.keywords.smoke).toBeUndefined();
  });
  it('重甲只減戰鬥傷害，不減指令和效果的傷害', () => {
    const t = new Table([{ ...order('hit', 'smoke'), effects: [{ trigger: 'ON_PLAY', actions: [{ action: 'DAMAGE', target: { kind: 'chosen' }, amount: 2 }] }] }]), e = t.put(1, 'armor');
    t.do({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'hit'), target: e.uid }); expect(t.unit(e.uid)?.damage).toBe(2);
    t.do(atk(t.put(0, 'art').uid, e.uid)); expect(t.unit(e.uid)).toBeUndefined();
  });
  it('重甲、狂怒、閃擊、空降', () => {
    const t = new Table(); const a = t.put(0, 'fury', 'front'), e = t.put(1, 'armor');
    t.do(atk(a.uid, e.uid)); expect(t.unit(e.uid)?.damage).toBe(1);
    t.do(atk(a.uid, 'hq1')); expect(t.act(atk(a.uid, 'hq1')).reason).toContain('攻擊過');
    const b = t.hand(0, 'blitz'); t.do({ type: 'PLAY_CARD', player: 0, uid: b }); t.do(mv(b));
    const c = t.hand(0, 'air'); t.do({ type: 'PLAY_CARD', player: 0, uid: c });
    expect(t.s.front.units.map((u) => u.uid)).toContain(c);
  });
  it('空降：前線被敵軍佔住時改到支援線', () => {
    const t = new Table(); t.put(1, 'inf', 'front'); const c = t.hand(0, 'air');
    t.do({ type: 'PLAY_CARD', player: 0, uid: c });
    expect(t.s.players[0].support.map((u) => u.uid)).toEqual([c]);
  });
  it('伏擊：先開火，擊毀對方就不受傷；對戰鬥機也有效', () => {
    for (const id of ['inf', 'ftr']) {
      const t = new Table(); const a = t.put(0, id), e = t.put(1, 'ambush', 'front'); t.unit(a.uid)!.damage = 1;
      t.do(atk(a.uid, e.uid));
      expect(t.unit(a.uid)).toBeUndefined(); expect(t.unit(e.uid)?.damage).toBe(0);
    }
  });
  it('伏擊每回合只有第一次被攻擊時有效，火砲也會把它用掉，下個回合恢復', () => {
    const t = new Table(), g = t.put(0, 'art'), a = t.put(0, 'inf'), c = t.put(0, 'inf'), e = t.put(1, 'ambush', 'front'); t.unit(e.uid)!.maxDefense = 9;
    for (const u of [a, c]) t.unit(u.uid)!.damage = 1;
    t.do(atk(g.uid, e.uid)); expect(t.unit(e.uid)?.damage).toBe(2);
    t.do(atk(a.uid, e.uid)); expect(t.unit(a.uid)).toBeUndefined(); expect(t.unit(e.uid)?.damage).toBe(4); // 同時開火
    t.do({ type: 'END_TURN', player: 0 }); t.do({ type: 'END_TURN', player: 1 });
    t.do(atk(c.uid, e.uid)); expect(t.unit(c.uid)).toBeUndefined(); expect(t.unit(e.uid)?.damage).toBe(4);
  });
  it('動員：自己的回合開始時 +1/+1，受傷就永久失去', () => {
    const t = new Table(), m = t.put(0, 'mob'), round = () => { t.do({ type: 'END_TURN', player: 0 }); t.do({ type: 'END_TURN', player: 1 }); };
    round(); round(); expect(t.unit(m.uid)).toMatchObject({ attack: 4, maxDefense: 5 });
    t.do({ type: 'END_TURN', player: 0 }); t.do({ type: 'ATTACK', player: 1, uid: t.put(1, 'art').uid, target: m.uid }); t.do({ type: 'END_TURN', player: 1 });
    expect(t.unit(m.uid)).toMatchObject({ attack: 4, maxDefense: 5, damage: 2 }); expect(t.unit(m.uid)?.keywords.mobilize).toBeUndefined();
  });
  it('同袍：只看同一條線的同國單位', () => {
    const t = new Table(); const b = t.put(0, 'bond');
    expect(attackOf(t, b)).toBe(2);
    t.put(0, 'other'); expect(attackOf(t, b)).toBe(2);
    t.put(0, 'inf'); expect(attackOf(t, b)).toBe(3);
  });
  it('掘壕：進前線時防禦 +2', () => {
    const t = new Table(); const d = t.put(0, 'dig');
    t.do(mv(d.uid)); expect(t.unit(d.uid)?.maxDefense).toBe(5);
  });
});

describe('地形', () => {
  it('雪原加坦克行動費，海岸加飛機攻擊，城區減前線步兵傷害，叢林給煙幕', () => {
    const snow = new Table([], 'snow'); expect(opCostOf(snow, snow.put(0, 'tank'))).toBe(2);
    const coast = new Table([], 'coast'); expect(attackOf(coast, coast.put(0, 'ftr'))).toBe(3);
    const city = new Table([], 'city'); const a = city.put(0, 'inf'), e = city.put(1, 'inf', 'front');
    city.do(atk(a.uid, e.uid)); expect(city.unit(e.uid)?.damage).toBe(1); expect(city.unit(a.uid)?.damage).toBe(2);
    const j = new Table([], 'jungle'); const uid = j.hand(0, 'inf'); j.do({ type: 'PLAY_CARD', player: 0, uid });
    expect(j.unit(uid)?.keywords.smoke).toBe(1);
  });
  it('沙漠：控制前線的一方回合開始多 1 補給', () => {
    const t = new Table([], 'desert'); t.put(1, 'inf', 'front');
    t.do({ type: 'END_TURN', player: 0 });
    expect(t.s.players[1].kredit).toBe(12);
  });
});
