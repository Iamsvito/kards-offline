import history from '../../data/history/cards.json';
import { describe, expect, it } from 'vitest';
import { isUnitType, type CardDef } from '../../src/cards/Card';
import { exportJson, importCsv, importJson } from '../../src/cards/CardLoader';
import { validateCard } from '../../src/cards/CardValidator';
import { effectText } from '../../src/cards/describe';
import { findHandler } from '../../src/effects/EffectRegistry';
import { ACTIONS } from '../../src/cards/Card';
import { playChoices } from '../../src/engine/ActionValidator';
import examples from '../../data/effects/examples.json';
import { core, mk, Table } from '../helpers';

/** 擺一個什麼目標都有的局面，實際打出或觸發這張卡 */
function exercise(c: CardDef): string {
  const t = new Table();
  t.s.players[0].kredit = 12; t.s.players[1].hand = [{ uid: 'h1', cardId: 'inf', costMod: 0 }];
  for (const id of ['tank', 'inf']) t.put(0, id).damage = 1;
  // 要打敵方前線的卡，前線就讓敵方佔住
  const foeFront = /"side":"enemy"[^}]*"filter":\{[^}]*"line":"front"/.test(JSON.stringify(c));
  const need = c.effects?.map((e) => e.condition?.type) ?? [];
  if (foeFront || need.includes('ENEMY_CONTROLS_FRONT')) t.put(1, 'big', 'front'); else t.put(0, 'inf', 'front').damage = 1;
  t.s.players[0].hq = 10; t.s.players[1].hq = 15;
  for (const id of ['tank', 'ftr', 'smoke', 'guard']) t.put(1, id);
  if (/"friendly"[^}]*"fighter"/.test(JSON.stringify(c))) t.put(0, 'ftr');
  if (need.includes('FEWER_UNITS')) t.s.players[0].support = [];
  if (c.type === 'countermeasure') {
    const r = c.counter!, src = r.sourceTypes?.[0] ?? 'infantry';
    const f = new Table(); f.s.players[1].hq = 10; f.counter(1, c.id); f.put(1, 'inf');
    const id = { infantry: 'inf', tank: 'tank', artillery: 'art', fighter: 'ftr', bomber: 'bmb' }[src];
    if (r.on === 'ATTACK') { const u = f.put(0, id, src === 'infantry' || src === 'tank' ? 'front' : 'support'); f.do({ type: 'ATTACK', player: 0, uid: u.uid, target: r.againstHq ? 'hq1' : f.s.players[1].support[0]!.uid }); }
    else if (r.on === 'MOVE') { const u = f.put(0, id); f.do({ type: 'MOVE', player: 0, uid: u.uid }); }
    else f.do({ type: 'PLAY_CARD', player: 0, uid: f.hand(0, r.on === 'ORDER' ? 'us_arsenal' : id) });
    expect(f.armed(1)).toBe(0);
    if (c.effects!.some((e) => e.actions.some((a) => a.action === 'CANCEL'))) expect(f.s.players[0].kredit).toBeLessThanOrEqual(10);
    return JSON.stringify([f.s.players, f.s.front]);
  }
  const before = JSON.stringify([t.s.players[1], t.s.front, t.s.delayed]);
  const uid = t.hand(0, c.id), choices = playChoices(t, 0, c);
  t.s.players[0].deck[0] = { uid: 'd1', cardId: 'inf', costMod: 0 };
  const r = t.act({ type: 'PLAY_CARD', player: 0, uid, ...(choices[0] ? { target: choices[0] } : {}) });
  if (!r.ok) throw new Error(`${c.id}：${r.reason}`);
  return before + r.events.map((e) => e.type).join();
}

describe('內建卡牌', () => {
  it('資料全部合法，規則文字都能產生', () => {
    for (const c of core.all()) {
      expect([c.id, validateCard(c, core)]).toEqual([c.id, []]);
      expect(effectText(c, core)).not.toMatch(/undefined|NaN/);
      if (c.effects?.length) expect(effectText(c, core).length).toBeGreaterThan(3);
    }
    expect(core.all().length).toBeGreaterThanOrEqual(263);
  });
  it('標成 TESTED 的每一張卡都真的在引擎裡打出過，效果有產生事件', () => {
    for (const c of core.all().filter((x) => x.status === 'TESTED')) {
      const log = exercise(c);
      if (c.effects?.some((e) => e.trigger === 'ON_DEPLOY' || e.trigger === 'ON_PLAY'))
        expect([c.id, /DAMAGE|HEAL|STATS|DRAW|KREDIT|SUMMON|TRANSFORM|RETURN|DISCARD|COPY|COST_REDUCED|READY|KEYWORD|DEATH|SUPPRESSED|RETREAT/.test(log.split(']').at(-1)!)]).toEqual([c.id, true]);
      if (c.effects?.some((e) => e.trigger === 'DELAYED')) expect(log).toContain('DELAY_SET');
    }
  });
  it('場上觸發的卡，觸發時機到了也會真的發動', () => {
    // 個別觸發時機的行為在 effects.test.ts 驗證；這裡確認每張卡的觸發資料接得上引擎
    for (const c of core.all().filter((x) => isUnitType(x.type))) for (const e of c.effects ?? []) {
      if (e.trigger === 'ON_DEPLOY' || e.trigger === 'PASSIVE') continue; // 光環在 effects.test.ts
      const t = new Table(); t.s.players[0].hq = 10; const front = c.type === 'infantry' || c.type === 'tank';
      const u = t.put(0, c.id); t.put(1, 'big'); t.put(0, 'tank').damage = 2;
      if (/"side":"enemy"[^}]*"line":"front"/.test(JSON.stringify(e))) t.put(1, 'big', 'front');
      const seen: string[] = [];
      const rec = (r: { events: Array<{ type: string }> }) => seen.push(...r.events.map((e) => e.type));
      if (e.trigger === 'ON_TURN_END') rec(t.do({ type: 'END_TURN', player: 0 }));
      if (e.trigger === 'ON_TURN_START') { t.do({ type: 'END_TURN', player: 0 }); rec(t.do({ type: 'END_TURN', player: 1 })); }
      if ((e.trigger === 'ON_MOVE' || e.trigger === 'ON_FRONTLINE_CAPTURE') && front) rec(t.do({ type: 'MOVE', player: 0, uid: u.uid }));
      if (e.trigger === 'ON_ORDER_PLAYED') rec(t.do({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'us_arsenal') }));
      if (e.trigger === 'ON_ATTACK') { if (front) t.do({ type: 'MOVE', player: 0, uid: u.uid }); t.do({ type: 'END_TURN', player: 0 }); t.do({ type: 'END_TURN', player: 1 }); rec(t.do({ type: 'ATTACK', player: 0, uid: u.uid, target: t.s.players[1].support[0]!.uid })); }
      if (e.trigger === 'ON_DEFEND' || e.trigger === 'ON_DEATH') { t.s.active = 1; const a = t.put(1, 'bmb'); if (e.trigger === 'ON_DEATH') { t.unit(u.uid)!.damage = t.unit(u.uid)!.maxDefense - 1; } rec(t.do({ type: 'ATTACK', player: 1, uid: a.uid, target: u.uid })); }
      if (e.trigger === 'ON_UNIT_DESTROYED') { const v = t.put(1, 'inf'); t.unit(v.uid)!.damage = 2; rec(t.do({ type: 'PLAY_CARD', player: 0, uid: t.hand(0, 'de_kessel'), target: v.uid })); }
      const want = { DAMAGE: 'DAMAGE', HEAL: 'HEAL', BUFF: 'STATS', DRAW: 'DRAW', DEBUFF: 'STATS', SUPPRESS: 'SUPPRESSED', SET_KEYWORD: 'KEYWORD_ADDED' }[e.actions[0]!.action as 'DAMAGE'];
      expect([c.id, seen.includes(want!)]).toEqual([c.id, true]);
    }
  });
  it('每種動作都有登記處理程式', () => { for (const a of ACTIONS) expect(findHandler(a)).toBeDefined(); });
});

describe('資料檢查與匯入', () => {
  it('data/effects 的範例全部合法', () => {
    for (const { text, type, ...rest } of examples.examples) {
      const { attack, defense, opCost, ...plain } = mk('x_example');
      const c = type === 'order' || type === 'countermeasure' ? { ...plain, type, ...rest } : { ...plain, attack, defense, opCost, type, ...rest };
      expect([text, validateCard(c, core)]).toEqual([text, []]);
    }
  });
  it('擋下寫錯或夾帶程式碼的資料', () => {
    const bad = (over: object) => validateCard({ ...mk('x1'), ...over }, core);
    expect(bad({})).toEqual([]);
    expect(bad({ script: 'alert(1)' })[0]).toContain('script');
    expect(bad({ cost: -1 })).not.toEqual([]);
    expect(bad({ nation: 'mars' })).not.toEqual([]);
    expect(bad({ art: 'https://example.com/x.png' })).not.toEqual([]);
    expect(bad({ effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'constructor' }] }] })).not.toEqual([]);
    expect(bad({ effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'DAMAGE', target: { kind: 'chosen' }, amount: 1 }] }] })[0]).toContain('target');
    expect(bad({ effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'CANCEL' }] }] })).not.toEqual([]);
    expect(bad({ effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'SUMMON', cardId: 'nope', count: 1 }] }] })[0]).toContain('nope');
  });
  it('JSON 匯出再匯入一致，匯入的卡不會自稱測試過，也不能蓋掉內建卡', () => {
    const r = importJson(exportJson([mk('x_one', { set: 'imported' }), mk('de_gren')]), core);
    expect(r.cards.map((c) => [c.id, c.status])).toEqual([['x_one', 'EFFECT_IMPLEMENTED']]);
    expect(r.errors[0]).toContain('內建');
    expect(importJson('{', core).errors).toHaveLength(1);
    expect(importJson('{"schemaVersion":9,"cards":[]}', core).errors[0]).toContain('版本');
  });
  it('讀得懂《紙上談兵》的 CSV 範本', () => {
    const csv = '\ufeff代號,名稱,國家,兵種,費用,攻擊,防禦,行動費,同名上限,關鍵字,目標,效果,歷史介紹\r\n,紙箱戰車,美國,坦克,3,2,5,1,3,守備、重甲1,,,"下雨天,不能出門"\r\n,橡皮筋狙擊手,英國,步兵,2,1,2,1,3,伏擊,敵方單位,傷害2,\r\n,下課鐘聲,美國,指令,2,0,0,0,3,,,抽牌1、總部回復2,\r\n,謎之卡,美國,指令,2,0,0,0,3,,,召喚彗星,\r\n';
    const r = importCsv(csv, core);
    expect(r.errors).toEqual([]);
    expect(r.cards.map((c) => [c.name, c.status])).toEqual([['紙箱戰車', 'EFFECT_IMPLEMENTED'], ['橡皮筋狙擊手', 'EFFECT_IMPLEMENTED'], ['下課鐘聲', 'EFFECT_IMPLEMENTED'], ['謎之卡', 'DATA_READY']]);
    expect(r.cards[0]).toMatchObject({ keywords: { guard: 1, armor: 1 }, flavor: '下雨天,不能出門' });
    expect(r.cards[3]?.pendingText).toBe('召喚彗星');
    expect(r.notes).toHaveLength(1);
  });
  it('每張內建卡都有歷史介紹，也沒有多出來的', () => {
    for (const c of core.all()) expect(c.flavor, c.id).toBeTruthy();
    expect(Object.keys(history).sort()).toEqual(core.all().map((c) => c.id).sort());
  });
});
